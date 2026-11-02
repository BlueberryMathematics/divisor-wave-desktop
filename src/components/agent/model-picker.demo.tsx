import { useState } from "react";
import { defineDemo } from "../gallery/types";
import { type ModelOption, ModelPicker } from "./model-picker";

const MODELS: ModelOption[] = [
  {
    id: "qwen3-8b",
    name: "Qwen3 8B",
    meta: "8B · Q4_K_M · 5.0 GB",
    capabilities: ["tools", "reasoning"],
    group: "Downloaded",
    recommended: true,
  },
  {
    id: "gemma3-12b",
    name: "Gemma 3 12B",
    meta: "12B · Q4_K_M · 7.3 GB",
    capabilities: ["vision", "tools"],
    group: "Downloaded",
  },
  {
    id: "llama-3.2-3b",
    name: "Llama 3.2 3B",
    meta: "3B · Q8_0 · 3.4 GB",
    capabilities: ["tools"],
    group: "Downloaded",
  },
  {
    id: "gpt-oss-20b",
    name: "gpt-oss 20B",
    meta: "20B · MXFP4 · 12.1 GB",
    capabilities: ["tools", "reasoning"],
    group: "Available",
  },
];

function Picker() {
  const [id, setId] = useState<string | null>("qwen3-8b");
  return <ModelPicker models={MODELS} value={id} onValueChange={setId} />;
}

export default defineDemo({
  name: "ModelPicker",
  description:
    "Choose a model, with size, quantization and capabilities (vision, tools, reasoning) on each row, grouped and with a fit hint.",
  category: "Models",
  examples: [{ title: "Grouped", render: () => <Picker /> }],
});
