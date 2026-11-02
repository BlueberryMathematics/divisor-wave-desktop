// Builds src/components/icons/iconify-sets.json: only the glyphs the app uses, from the
// @iconify-json collections (dev deps), so the extra icon sets cost a few hundred KB, not 100 MB.
// Run: node scripts/gen-icon-sets.mjs. Each name tries its candidates in order; misses fail loudly.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { getIconData } from "@iconify/utils";

const require = createRequire(import.meta.url);

// semantic name -> base words to try, most specific first
const WORDS = {
  Activity: ["activity", "pulse", "heart-rate", "chart-line", "health"],
  AlertTriangle: ["alert-triangle", "warning", "danger-triangle", "warning-triangle", "alert"],
  AlignCenter: ["align-center", "text-align-center", "format-align-center", "text-align-center-24"],
  AlignLeft: ["align-left", "text-align-left", "format-align-left"],
  AlignRight: ["align-right", "text-align-right", "format-align-right"],
  Archive: ["archive", "inventory", "box"],
  ArrowDown: ["arrow-down"],
  ArrowUp: ["arrow-up"],
  Ban: ["block", "forbidden", "prohibited", "ban", "forbid", "close-circle"],
  Bell: ["bell", "notifications", "notification", "alert"],
  Bold: ["text-bold", "bold", "format-bold"],
  Bot: ["robot", "bot", "smart-toy", "robot-face"],
  Brain: ["brain", "psychology", "brain-circuit"],
  Bug: ["bug", "bug-report"],
  Check: ["check", "checkmark", "done", "tick-01"],
  CheckCircle2: ["check-circle", "checkmark-circle", "check-circle-2", "checkmark-circle-01", "check-box"],
  ChevronDown: [
    "chevron-down",
    "alt-arrow-down",
    "arrow-down-01",
    "down",
    "expand-more",
    "keyboard-arrow-down",
  ],
  ChevronLeft: ["chevron-left", "alt-arrow-left", "arrow-left-01", "left", "keyboard-arrow-left"],
  ChevronRight: ["chevron-right", "alt-arrow-right", "arrow-right-01", "right", "keyboard-arrow-right"],
  ChevronsUpDown: [
    "chevrons-vertical",
    "sort-vertical",
    "unfold-more",
    "chevron-up-down",
    "arrow-up-down",
    "sort",
    "up-down",
  ],
  Code2: ["code", "code-simple", "code-2"],
  Copy: ["copy", "content-copy", "copy-01"],
  Download: ["download", "download-minimalistic", "download-01", "arrow-download"],
  Eye: ["eye", "visibility", "view"],
  File: ["file", "draft", "document", "file-01", "file-blank"],
  FileCode: ["file-code", "code-file", "code-blocks", "document-code", "file-code-01"],
  FileSearch: ["file-search", "find-in-page", "document-search", "file-search-01", "zoom-in"],
  FileText: ["file-text", "document-text", "description", "file-02", "article", "note"],
  FolderOpen: ["folder-open", "folder-with-files", "folder-01", "folder"],
  FolderPlus: ["folder-plus", "create-new-folder", "folder-add", "add-folder", "folder-add-01"],
  Gauge: ["speedometer", "gauge", "speed", "dashboard-speed-01", "speedometer-middle"],
  Globe: ["globe", "globe-02", "language", "public", "earth", "web"],
  ImageIcon: ["image", "gallery", "image-01", "photo", "pic"],
  Inbox: ["inbox", "mailbox", "inbox-line", "move-to-inbox"],
  Info: ["info", "info-circle", "information-circle", "information"],
  Italic: ["text-italic", "italic", "format-italic"],
  KeyRound: ["key", "key-01", "key-round", "key-2", "password"],
  LayoutDashboard: [
    "dashboard",
    "widget",
    "layout-dashboard",
    "dashboard-square-01",
    "grid-view",
    "grid",
    "apps",
  ],
  Lightbulb: ["lightbulb", "bulb", "lightbulb-minimalistic", "idea", "lightbulb-2"],
  MessageSquare: ["message-square", "chat", "chat-square", "message", "chat-bubble", "message-01", "comment"],
  Minus: ["minus", "remove", "subtract"],
  Monitor: ["monitor", "desktop", "computer", "display"],
  Moon: ["moon", "dark-mode", "weather-moon", "night"],
  MoreHorizontal: [
    "more-horizontal",
    "more-horiz",
    "menu-dots",
    "more-horizontal-circle-01",
    "more-1",
    "more",
  ],
  NotebookPen: ["notebook", "notebook-pen", "book-edit", "edit-note", "notebook-01", "note-edit", "notes"],
  Paintbrush: ["paintbrush", "brush", "paint-brush", "pallete-2", "paint-brush-01"],
  Palette: ["palette", "pallete", "color-picker", "paint-board", "art"],
  PanelLeft: [
    "panel-left",
    "sidebar-left",
    "dock-to-right",
    "layout-left",
    "side-bar",
    "sidebar",
    "panel-left-contract",
  ],
  PanelRight: ["panel-right", "sidebar-right", "dock-to-left", "layout-right", "panel-right-contract"],
  Paperclip: ["paperclip", "attach", "attachment", "attach-file", "link"],
  Pencil: ["pencil", "edit", "pen", "pen-01", "edit-02"],
  Pin: ["pin", "pushpin", "keep", "pin-02"],
  Play: ["play", "play-arrow", "play-circle"],
  Plus: ["plus", "add", "add-01", "plus-sign"],
  Redo2: ["redo", "undo-right", "arrow-redo", "redo-02", "forward"],
  Undo2: ["undo", "undo-left", "arrow-undo", "undo-02", "reply"],
  RotateCcw: [
    "rotate-ccw",
    "restart",
    "refresh-ccw",
    "arrow-counterclockwise",
    "history",
    "replay",
    "rotate-left",
    "reload",
  ],
  RotateCw: ["rotate-cw", "refresh", "arrow-clockwise", "rotate-right", "redo", "reload"],
  Search: ["search", "magnifer", "search-01", "magnifying-glass"],
  SearchX: [
    "search-off",
    "search-remove",
    "magnifer-zoom-out",
    "search-remove-01",
    "zoom-out",
    "search-dismiss",
  ],
  Send: ["send", "plain", "paper-plane", "send-01", "plain-2", "mail-send"],
  Settings: ["settings", "settings-cog", "settings-02", "settings-3", "gear"],
  Settings2: ["tune", "settings-2", "tuning", "settings-adjust", "sliders", "options", "slider-horizontal"],
  Shapes: ["shapes", "category", "category-2", "dashboard-square-02"],
  Share2: ["share", "share-2", "share-08", "share-android"],
  ShieldQuestion: ["shield-question", "shield-warning", "shield", "privacy-tip", "security"],
  Sparkle: ["sparkle", "star-shine", "magic-star", "magic", "spark"],
  Sparkles: ["sparkles", "stars", "magic-stick", "ai-magic", "auto-awesome", "sparkle"],
  Square: ["square", "stop", "checkbox-blank", "square-shape"],
  SquareTerminal: ["terminal", "code-square", "window-terminal", "terminal-2"],
  Star: ["star"],
  Sun: ["sun", "light-mode", "weather-sunny", "sun-03"],
  ThumbsUp: ["thumbs-up", "like", "thumb-up", "like-01"],
  Trash2: ["trash", "trash-bin", "delete", "trash-bin-trash", "delete-02", "delete-2"],
  Underline: ["text-underline", "underline", "format-underlined"],
  User: ["user", "person", "user-rounded", "user-03"],
  WrapText: ["wrap-text", "text-wrap", "wrap", "text-wrap-on"],
  Wrench: ["wrench", "build", "settings-minimalistic", "wrench-01", "tool"],
  X: ["close", "x", "cancel", "dismiss", "cancel-01"],
  XCircle: ["close-circle", "cancel-circle", "x-circle", "dismiss-circle", "cancel", "error"],
};

// Full glyph ids, for names the word lists above don't find in a set.
const OVERRIDES = {
  pixel: {
    Ban: "cancel",
    XCircle: "close-box",
    Bold: "letter-b",
    Italic: "letter-i",
    Underline: "letter-u",
    Brain: "cpu",
    CheckCircle2: "checkbox-on",
    FileCode: "script",
    Gauge: "speed-medium",
    Info: "circle-info",
    Palette: "colors-swatch",
    PanelLeft: "layout-sidebar-left",
    PanelRight: "layout-sidebar-right",
    Wrench: "tools",
  },
  solar: {
    AlignCenter: "align-horizontal-center-bold-duotone",
    Shapes: "layers-bold-duotone",
    WrapText: "text-bold-duotone",
  },
  huge: { Settings2: "sliders-horizontal" },
  mingcute: {
    ChevronsUpDown: "selector-vertical-line",
    FileText: "document-line",
    FolderPlus: "new-folder-line",
    Gauge: "dashboard-3-line",
    Undo2: "corner-up-left-line",
    Redo2: "corner-up-right-line",
    Shapes: "triangle-line",
    WrapText: "paragraph-line",
    Settings: "settings-3-line",
    Plus: "add-line",
    Minus: "line-line",
    Paintbrush: "paint-brush-line",
    Settings2: "settings-2-line",
    Ban: "forbid-circle-line",
  },
  material: {
    Activity: "monitor-heart-rounded",
    ArrowDown: "arrow-downward-rounded",
    ArrowUp: "arrow-upward-rounded",
    Pin: "keep-rounded",
  },
  fluent: { Palette: "color-20-regular", SquareTerminal: "window-console-20-regular" },
};

const SETS = [
  { id: "pixel", pack: "pixelarticons", suffixes: [""] },
  { id: "solar", pack: "solar", suffixes: ["-bold-duotone", "-line-duotone"] },
  { id: "huge", pack: "hugeicons", suffixes: ["", "-01", "-02"] },
  { id: "mingcute", pack: "mingcute", suffixes: ["-line", "-2-line", "-1-line", "-3-line"] },
  { id: "material", pack: "material-symbols", suffixes: ["-rounded", "-outline-rounded", ""] },
  { id: "fluent", pack: "fluent", suffixes: ["-20-regular", "-24-regular", "-16-regular"] },
];

const out = {};
let misses = 0;
for (const set of SETS) {
  const coll = require(`@iconify-json/${set.pack}/icons.json`);
  const icons = {};
  for (const [name, words] of Object.entries(WORDS)) {
    let hit;
    const forced = OVERRIDES[set.id]?.[name];
    if (forced) {
      const data = getIconData(coll, forced);
      if (data) hit = { id: forced, ...data };
    }
    if (!hit)
      outer: for (const w of words) {
        for (const s of set.suffixes) {
          const data = getIconData(coll, w + s);
          if (data) {
            hit = { id: w + s, ...data };
            break outer;
          }
        }
      }
    if (!hit) {
      misses++;
      console.error(`${set.id}: no glyph for ${name}`);
      continue;
    }
    const { body, width = 16, height = 16 } = hit;
    icons[name] = [`0 0 ${width} ${height}`, body];
    if (process.argv.includes("-v")) console.log(set.id, name, hit.id);
  }
  out[set.id] = icons;
}
writeFileSync(
  new URL("../src/components/icons/iconify-sets.json", import.meta.url),
  `${JSON.stringify(out)}\n`,
);
if (misses) process.exit(1);
