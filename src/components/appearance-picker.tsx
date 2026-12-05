import {
  Bell,
  Bot,
  Check,
  Copy,
  ICON_SETS,
  IconSetScope,
  Monitor,
  Moon,
  Paintbrush,
  Palette as PaletteIcon,
  Search,
  Settings,
  Sun,
  Trash2,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { Tab, Tabs, TabsList, TabsPanel } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { type AppearanceTab, type Theme, useSettings } from "@/stores/settings";
import { FONT_PACKS } from "@/theme/fonts";
import { accentColor, CUSTOM_PALETTE_ID, findPalette, PALETTES, type Palette } from "@/theme/palettes";
import { DEFAULT_GLASS, STYLES } from "@/theme/styles";

const MODES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

export function ModePicker({ compact = false }: { compact?: boolean }) {
  const theme = useSettings((s) => s.theme);
  const setTheme = useSettings((s) => s.setTheme);
  return (
    <fieldset className="flex w-fit rounded-control border bg-surface-sunken p-0.5" aria-label="Color mode">
      {MODES.map(({ value, label, icon: Icon }) => (
        <button
          type="button"
          key={value}
          aria-pressed={theme === value}
          aria-label={label}
          title={label}
          onClick={() => setTheme(value)}
          className={cn(
            "flex h-7 items-center gap-1.5 rounded-control px-2.5 text-xs text-ink-muted transition-colors hover:text-ink aria-pressed:bg-surface-raised aria-pressed:text-ink aria-pressed:shadow-control",
            compact && "w-8 justify-center px-0",
          )}
        >
          <Icon className="size-3.5" />
          {!compact && label}
        </button>
      ))}
    </fieldset>
  );
}

export function StylePicker({ compact = false }: { compact?: boolean }) {
  const style = useSettings((s) => s.style);
  const setStyle = useSettings((s) => s.setStyle);
  return (
    <div
      className={cn("grid gap-2", compact ? "grid-cols-3" : "sm:grid-cols-3")}
      role="radiogroup"
      aria-label="Style"
    >
      {STYLES.map((s) => (
        // biome-ignore lint/a11y/useSemanticElements: a card-shaped radio, styled as a button
        <button
          type="button"
          role="radio"
          key={s.id}
          aria-checked={style === s.id}
          onClick={() => setStyle(s.id)}
          className="group flex flex-col gap-2 rounded-surface border bg-surface-raised p-3 text-left transition-[border-color,box-shadow] hover:border-ink-muted/40 aria-checked:border-accent aria-checked:ring-2 aria-checked:ring-accent/25"
        >
          <StylePreview control={s.preview.control} surface={s.preview.surface} glass={s.id === "glass"} />
          <div>
            <div className="text-sm font-medium">{s.name}</div>
            {!compact && <div className="text-xs text-ink-muted">{s.description}</div>}
          </div>
        </button>
      ))}
    </div>
  );
}

/** A tiny drawing of a card, a button and a field in that style's corner sizes. */
function StylePreview({ control, surface, glass }: { control: string; surface: string; glass: boolean }) {
  return (
    <div
      aria-hidden
      className="relative h-14 overflow-hidden bg-surface-sunken"
      style={{
        borderRadius: `min(${surface}, 0.75rem)`,
        backgroundImage: glass
          ? "radial-gradient(circle at 20% 20%, color-mix(in oklch, var(--accent) 45%, transparent), transparent 60%), radial-gradient(circle at 85% 80%, color-mix(in oklch, var(--accent) 30%, transparent), transparent 55%)"
          : undefined,
      }}
    >
      <div
        className={cn(
          "absolute inset-x-2 top-2 bottom-2 flex items-end gap-1.5 border p-1.5",
          glass ? "bg-white/30 dark:bg-white/10" : "bg-surface-raised",
        )}
        style={{ borderRadius: `min(${surface}, 0.6rem)` }}
      >
        <span className="h-3 w-8 bg-accent" style={{ borderRadius: control }} />
        <span className="h-3 flex-1 border bg-surface" style={{ borderRadius: control }} />
      </div>
    </div>
  );
}

function Swatch({
  palette,
  selected,
  onSelect,
}: {
  palette: Palette;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a swatch-shaped radio
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={palette.name}
      title={palette.name}
      onClick={onSelect}
      className="group flex flex-col items-center gap-1.5 text-xs text-ink-muted"
    >
      <span
        className="relative flex size-9 items-center justify-center rounded-full shadow-control ring-offset-2 ring-offset-surface transition-[scale,box-shadow] group-hover:scale-105 group-aria-checked:ring-2 group-aria-checked:ring-accent"
        style={{
          background: `conic-gradient(from 210deg, ${accentColor(palette)} 0 62%, oklch(0.7 ${palette.chroma} ${palette.hue2}) 62% 100%)`,
        }}
      >
        {selected && (
          <Check
            className={cn(
              "size-4",
              palette.inkOnAccent === "dark" ? "text-black/75" : "text-white drop-shadow",
            )}
            strokeWidth={3}
          />
        )}
      </span>
      <span className="group-aria-checked:text-ink">{palette.name}</span>
    </button>
  );
}

export function PalettePicker({ compact = false }: { compact?: boolean }) {
  const palette = useSettings((s) => s.palette);
  const setPalette = useSettings((s) => s.setPalette);
  const custom = useSettings((s) => s.customPalette);
  const setCustom = useSettings((s) => s.setCustomPalette);
  const customPalette = findPalette(CUSTOM_PALETTE_ID, custom);

  // Custom starts from the theme you were on, so tweaking a hue doesn't jump somewhere else first.
  const pickCustom = () => {
    if (palette !== CUSTOM_PALETTE_ID) {
      const { hue, hue2, chroma, neutralChroma, lightL } = findPalette(palette, custom);
      setCustom({ hue, hue2, chroma, neutralChroma, lightL: lightL ?? 0.55 });
    }
    setPalette(CUSTOM_PALETTE_ID);
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        className={cn(
          "grid gap-x-2 gap-y-3",
          compact ? "grid-cols-6" : "grid-cols-5 sm:grid-cols-7 md:grid-cols-10",
        )}
        role="radiogroup"
        aria-label="Color theme"
      >
        {PALETTES.map((p) => (
          <Swatch key={p.id} palette={p} selected={palette === p.id} onSelect={() => setPalette(p.id)} />
        ))}
        <Swatch palette={customPalette} selected={palette === CUSTOM_PALETTE_ID} onSelect={pickCustom} />
      </div>
      {palette === CUSTOM_PALETTE_ID && <CustomPaletteEditor compact={compact} />}
    </div>
  );
}

const hueTrack = (l: number, c: number) =>
  `linear-gradient(to right, ${Array.from({ length: 13 }, (_, i) => `oklch(${l} ${c} ${i * 30})`).join(", ")})`;

function CustomPaletteEditor({ compact }: { compact: boolean }) {
  const custom = useSettings((s) => s.customPalette);
  const setCustom = useSettings((s) => s.setCustomPalette);
  const p = findPalette(CUSTOM_PALETTE_ID, custom);
  const l = p.lightL ?? 0.55;
  // Hue tracks stay readable even when vividness is turned right down.
  const c = Math.max(p.chroma, 0.12);
  return (
    <div className="flex flex-col gap-4 rounded-surface border bg-surface-sunken p-4">
      <div className="flex items-center gap-3">
        <PaletteIcon className="size-4 shrink-0 text-ink-muted" />
        <span className="flex-1 text-sm font-medium">Custom palette</span>
        <span
          className="rounded-control px-3 py-1 text-xs font-medium shadow-control"
          style={{
            background: accentColor(p),
            color: p.inkOnAccent === "dark" ? "oklch(0.22 0 0)" : "oklch(0.99 0 0)",
          }}
        >
          Button
        </span>
        <span
          aria-hidden
          className="size-6 rounded-full shadow-control"
          style={{ background: `oklch(0.7 ${p.chroma} ${p.hue2})` }}
        />
      </div>
      <div className={cn("grid gap-4", !compact && "sm:grid-cols-2")}>
        <CustomSlider
          label="Hue"
          value={Math.round(p.hue)}
          max={360}
          format={(v) => `${v}°`}
          track={hueTrack(0.68, c)}
          onChange={(hue) => setCustom({ hue })}
        />
        <CustomSlider
          label="Second hue"
          value={Math.round(p.hue2)}
          max={360}
          format={(v) => `${v}°`}
          track={hueTrack(0.72, c)}
          onChange={(hue2) => setCustom({ hue2 })}
        />
        <CustomSlider
          label="Vividness"
          value={Math.round(p.chroma * 100)}
          max={22}
          format={(v) => `${v}%`}
          track={`linear-gradient(to right, oklch(${l} 0 ${p.hue}), oklch(${l} 0.22 ${p.hue}))`}
          onChange={(v) => setCustom({ chroma: v / 100 })}
        />
        <CustomSlider
          label="Brightness"
          value={Math.round(l * 100)}
          min={35}
          max={85}
          format={(v) => `${v}%`}
          track={`linear-gradient(to right, oklch(0.35 ${p.chroma} ${p.hue}), oklch(0.85 ${p.chroma} ${p.hue}))`}
          onChange={(v) => setCustom({ lightL: v / 100 })}
        />
        <CustomSlider
          label="Surface tint"
          value={Math.round(p.neutralChroma * 1000)}
          max={20}
          format={(v) => (v === 0 ? "none" : `${v}`)}
          // Exaggerated so the track shows which way is "more"; real tints are subtle.
          track={`linear-gradient(to right, oklch(0.93 0 0), oklch(0.93 0.05 ${p.hue}))`}
          onChange={(v) => setCustom({ neutralChroma: v / 1000 })}
        />
      </div>
    </div>
  );
}

/** How much the palette colors the whole app, in every style. */
function TintControl() {
  const tint = useSettings((s) => s.tint);
  const setTint = useSettings((s) => s.setTint);
  return (
    <CustomSlider
      label="Color strength"
      value={tint}
      max={60}
      format={(v) => `${v}%`}
      track="linear-gradient(to right, var(--surface-0), var(--accent))"
      onChange={setTint}
    />
  );
}

/** The Glass material's knobs; shown only while Glass is the style. */
function GlassControls({ compact }: { compact: boolean }) {
  const style = useSettings((s) => s.style);
  const g = useSettings((s) => s.glass);
  const setGlass = useSettings((s) => s.setGlass);
  if (style !== "glass") return null;
  const pct = (v: number) => `${v}%`;
  const ramp = "linear-gradient(to right, oklch(0.6 0 0 / 0.15), oklch(0.6 0 0 / 0.6))";
  const changed = JSON.stringify(g) !== JSON.stringify(DEFAULT_GLASS);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Glass</span>
        {changed && (
          <Button variant="ghost" size="sm" onClick={() => setGlass(DEFAULT_GLASS)}>
            Reset
          </Button>
        )}
      </div>
      <div className={cn("grid gap-4", !compact && "sm:grid-cols-2")}>
        <CustomSlider
          label="Blur"
          value={g.blur}
          max={60}
          format={(v) => `${v}px`}
          track={ramp}
          onChange={(blur) => setGlass({ blur })}
        />
        <CustomSlider
          label="Saturation"
          value={g.saturation}
          min={100}
          max={300}
          format={pct}
          track="linear-gradient(to right, oklch(0.7 0 0), oklch(0.7 0.18 330), oklch(0.7 0.18 200))"
          onChange={(saturation) => setGlass({ saturation })}
        />
        <CustomSlider
          label="Opacity"
          value={g.opacity}
          min={20}
          max={200}
          format={pct}
          track={ramp}
          onChange={(opacity) => setGlass({ opacity })}
        />
        <CustomSlider
          label="Edge refraction"
          value={g.refraction}
          max={250}
          format={pct}
          track="linear-gradient(to right, oklch(1 0 0 / 0), oklch(1 0 0 / 0.9))"
          onChange={(refraction) => setGlass({ refraction })}
        />
      </div>
    </div>
  );
}

function CustomSlider({
  label,
  value,
  min = 0,
  max,
  format,
  track,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max: number;
  format: (v: number) => string;
  track: string;
  onChange: (v: number) => void;
}) {
  return (
    <Field>
      <div className="flex justify-between">
        <FieldLabel>{label}</FieldLabel>
        <span className="font-mono text-xs text-ink-muted tabular-nums">{format(value)}</span>
      </div>
      <Slider
        value={value}
        min={min}
        max={max}
        track={track}
        thumbLabels={[label]}
        onValueChange={(v) => onChange(v as number)}
      />
    </Field>
  );
}

const PREVIEW_ICONS = [Search, Settings, Bell, Copy, Trash2, Bot];

/** Swaps every icon in the app between the sets in components/icons. */
export function IconSetPicker({ compact = false }: { compact?: boolean }) {
  const iconSet = useSettings((s) => s.iconSet);
  const setIconSet = useSettings((s) => s.setIconSet);
  return (
    <div
      className={cn("grid gap-2", compact ? "grid-cols-2" : "sm:grid-cols-3 lg:grid-cols-5")}
      role="radiogroup"
      aria-label="Icon set"
    >
      {ICON_SETS.map((set) => (
        // biome-ignore lint/a11y/useSemanticElements: a card-shaped radio, styled as a button
        <button
          type="button"
          role="radio"
          key={set.id}
          aria-checked={iconSet === set.id}
          onClick={() => setIconSet(set.id)}
          className="flex flex-col gap-2.5 rounded-surface border bg-surface-raised p-3 text-left transition-[border-color,box-shadow] hover:border-ink-muted/40 aria-checked:border-accent aria-checked:ring-2 aria-checked:ring-accent/25"
        >
          <IconSetPreview setId={set.id} />
          <div>
            <div className="text-sm font-medium">{set.name}</div>
            {!compact && <div className="text-xs text-ink-muted">{set.description}</div>}
          </div>
        </button>
      ))}
    </div>
  );
}

// Each preview renders in its own set, whatever the app is using, by overriding the store read.
function IconSetPreview({ setId }: { setId: (typeof ICON_SETS)[number]["id"] }) {
  return (
    <IconSetScope setId={setId}>
      <div aria-hidden className="flex items-center gap-2 text-ink-muted [&_svg]:size-4">
        {PREVIEW_ICONS.map((Icon, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
          <Icon key={i} />
        ))}
      </div>
    </IconSetScope>
  );
}

/** Font packs from theme/fonts.ts, each card drawn in its own faces. */
export function FontPicker({ compact = false }: { compact?: boolean }) {
  const fontPack = useSettings((s) => s.fontPack);
  const setFontPack = useSettings((s) => s.setFontPack);
  return (
    <div
      className={cn("grid gap-2", compact ? "grid-cols-3" : "sm:grid-cols-3 lg:grid-cols-5")}
      role="radiogroup"
      aria-label="Fonts"
    >
      {FONT_PACKS.map((f) => (
        // biome-ignore lint/a11y/useSemanticElements: a card-shaped radio, styled as a button
        <button
          type="button"
          role="radio"
          key={f.id}
          aria-checked={fontPack === f.id}
          onClick={() => setFontPack(f.id)}
          className="flex flex-col gap-1.5 rounded-surface border bg-surface-raised p-3 text-left transition-[border-color,box-shadow] hover:border-ink-muted/40 aria-checked:border-accent aria-checked:ring-2 aria-checked:ring-accent/25"
        >
          <div aria-hidden className="flex items-baseline gap-2">
            <span className="text-2xl leading-none" style={{ fontFamily: f.ui ?? "var(--font-ui)" }}>
              Aa
            </span>
            <span className="text-xs text-ink-muted" style={{ fontFamily: f.mono ?? "var(--font-code)" }}>
              {"{ 0x1f }"}
            </span>
          </div>
          <div>
            <div className="text-sm font-medium" style={{ fontFamily: f.ui ?? "var(--font-ui)" }}>
              {f.name}
            </div>
            {!compact && <div className="text-xs text-ink-muted">{f.description}</div>}
          </div>
        </button>
      ))}
    </div>
  );
}

const TABS: { id: AppearanceTab; label: string }[] = [
  { id: "style", label: "Style" },
  { id: "colors", label: "Colors" },
  { id: "icons", label: "Icons" },
  { id: "fonts", label: "Fonts" },
];

/**
 * Every appearance control, one tab per kind. Settings, the paintbrush panel and the Components
 * page all render this, so they can't drift apart; the open tab is shared through settings.
 */
export function AppearancePanel({ compact = false }: { compact?: boolean }) {
  const tab = useSettings((s) => s.appearanceTab);
  const setTab = useSettings((s) => s.setAppearanceTab);
  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as AppearanceTab)} className="gap-4">
      <div className="flex items-center justify-between gap-3">
        <TabsList variant="pill">
          {TABS.map((t) => (
            <Tab key={t.id} value={t.id}>
              {t.label}
            </Tab>
          ))}
        </TabsList>
        <ModePicker compact={compact} />
      </div>
      <TabsPanel value="style" className="flex flex-col gap-4">
        <StylePicker compact={compact} />
        <GlassControls compact={compact} />
      </TabsPanel>
      <TabsPanel value="colors" className="flex flex-col gap-4">
        <TintControl />
        <PalettePicker compact={compact} />
      </TabsPanel>
      <TabsPanel value="icons">
        <IconSetPicker compact={compact} />
      </TabsPanel>
      <TabsPanel value="fonts">
        <FontPicker compact={compact} />
      </TabsPanel>
    </Tabs>
  );
}

/** The paintbrush in the sidebar footer: the appearance panel beside the sidebar, from any page. */
export function AppearanceButton({ className }: { className?: string }) {
  return (
    <Popover>
      <PopoverTrigger
        render={<IconButton className={className} label="Appearance" icon={<Paintbrush />} />}
      />
      <PopoverContent
        side="right"
        align="end"
        sideOffset={10}
        className="flex max-h-[min(var(--available-height),40rem)] w-[26rem] flex-col gap-3 overflow-y-auto p-4 data-starting-style:-translate-x-2 data-ending-style:-translate-x-2"
      >
        <PopoverTitle>Appearance</PopoverTitle>
        <AppearancePanel compact />
      </PopoverContent>
    </Popover>
  );
}
