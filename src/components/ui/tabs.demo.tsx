import { Bell, KeyRound, User } from "@/components/icons";
import { defineDemo } from "../gallery/types";
import { Tab, Tabs, TabsList, TabsPanel } from "./tabs";

const panel = "rounded-surface border border-dashed p-4 text-sm text-ink-muted";

export default defineDemo({
  name: "Tabs",
  description:
    "Switch between views without leaving the page. Arrow keys move between tabs. `underline` for page sections, `pill` for compact switchers.",
  category: "Navigation",
  examples: [
    {
      title: "Underline",
      render: () => (
        <Tabs defaultValue="account" className="w-full">
          <TabsList>
            <Tab value="account">
              <User /> Account
            </Tab>
            <Tab value="security">
              <KeyRound /> Security
            </Tab>
            <Tab value="notifications">
              <Bell /> Notifications
            </Tab>
            <Tab value="billing" disabled>
              Billing
            </Tab>
          </TabsList>
          <TabsPanel value="account" className={panel}>
            Name, email and avatar.
          </TabsPanel>
          <TabsPanel value="security" className={panel}>
            Password and two-factor settings.
          </TabsPanel>
          <TabsPanel value="notifications" className={panel}>
            What we email you about.
          </TabsPanel>
        </Tabs>
      ),
    },
    {
      title: "Pill",
      render: () => (
        <Tabs defaultValue="week" className="w-full">
          <TabsList variant="pill">
            <Tab value="day">Day</Tab>
            <Tab value="week">Week</Tab>
            <Tab value="month">Month</Tab>
          </TabsList>
          <TabsPanel value="day" className={panel}>
            Today's activity.
          </TabsPanel>
          <TabsPanel value="week" className={panel}>
            The last 7 days.
          </TabsPanel>
          <TabsPanel value="month" className={panel}>
            The last 30 days.
          </TabsPanel>
        </Tabs>
      ),
    },
    {
      title: "Vertical",
      render: () => (
        <Tabs defaultValue="general" orientation="vertical" className="w-full">
          <TabsList className="w-36">
            <Tab value="general">General</Tab>
            <Tab value="appearance">Appearance</Tab>
            <Tab value="advanced">Advanced</Tab>
          </TabsList>
          <TabsPanel value="general" className={panel}>
            General settings.
          </TabsPanel>
          <TabsPanel value="appearance" className={panel}>
            Theme and density.
          </TabsPanel>
          <TabsPanel value="advanced" className={panel}>
            Logs and experimental flags.
          </TabsPanel>
        </Tabs>
      ),
    },
  ],
});
