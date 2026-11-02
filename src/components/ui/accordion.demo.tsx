import { defineDemo } from "../gallery/types";
import { Accordion, AccordionItem, AccordionPanel, AccordionTrigger } from "./accordion";

const FAQ = [
  [
    "Where is my data stored?",
    "Notes live on this device in IndexedDB. The backend keeps nothing between launches.",
  ],
  ["Does it work offline?", "Yes. The UI and backend both run locally; only updates need the network."],
  ["How do I reset everything?", "Settings → Advanced → Reset, or delete the app's data folder."],
] as const;

export default defineDemo({
  name: "Accordion",
  description:
    "Sections that expand and collapse in place. Good for FAQs and advanced settings that most people skip.",
  category: "Layout",
  examples: [
    {
      title: "Multiple open",
      render: () => (
        <Accordion multiple defaultValue={["0"]} className="max-w-md">
          {FAQ.map(([q, a], i) => (
            <AccordionItem key={q} value={String(i)}>
              <AccordionTrigger>{q}</AccordionTrigger>
              <AccordionPanel>{a}</AccordionPanel>
            </AccordionItem>
          ))}
        </Accordion>
      ),
    },
    {
      title: "One at a time",
      render: () => (
        <Accordion className="max-w-md">
          {FAQ.map(([q, a], i) => (
            <AccordionItem key={q} value={String(i)}>
              <AccordionTrigger>{q}</AccordionTrigger>
              <AccordionPanel>{a}</AccordionPanel>
            </AccordionItem>
          ))}
        </Accordion>
      ),
    },
  ],
});
