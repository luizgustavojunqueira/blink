import { Fragment, useMemo } from "react";
import { paneIsActive, usePaneValue } from "../../hooks/usePane";
import { useConfigStore } from "../../lib/config/store";
import { useAgents } from "../../hooks/useItems";
import { configRows, sectionOf, type ConfigRow } from "../../lib/config/rows";
import type { GetAgentResponse } from "../../types/backend";
import { isBuiltinTheme } from "../../lib/theme";
import Breadcrumb from "../breadcrumb/breadcrumb";
import ConfigRowView from "./configRow";
import { t } from "../../lib/i18n";
import { useTouch } from "../../hooks/useTouch";

interface IConfigPane {
  paneId: string;
}

function SectionHeader({ title, note }: { title: string; note?: string }) {
  return (
    <li className="flex flex-col px-4 pt-4 pb-1">
      <span className="font-medium text-fg-dim border-b border-accent/10">
        {title}
      </span>
      {note && <span className="text-xs text-fg-muted pointer-coarse:hidden">{note}</span>}
    </li>
  );
}

function header(row: ConfigRow, theme: string) {
  switch (row.kind) {
    case "theme":
      return (
        <SectionHeader
          title={t("settings.theme")}
          note={
            isBuiltinTheme(theme)
              ? t("settings.themeHelp")
              : t("settings.themeCustomHelp")
          }
        />
      );
    case "color":
      return (
        <SectionHeader title={t("settings.colors", { theme })} note={t("settings.colorsHelp")} />
      );
    case "key":
      return (
        <SectionHeader
          title={t("settings.keys")}
          note={t("settings.keysHelp")}
        />
      );
    case "animations":
      return (
        <SectionHeader
          title={t("settings.animations")}
          note={t("settings.animationsHelp")}
        />
      );
    case "language":
      return (
        <SectionHeader
          title={t("settings.language")}
          note={t("settings.languageHelp")}
        />
      );
    case "agent":
    case "agentNew":
      return (
        <SectionHeader
          title={t("settings.agents")}
          note={t("settings.agentsHelp")}
        />
      );
  }
}

const NO_AGENTS: GetAgentResponse[] = [];

export default function ConfigPane({ paneId }: IConfigPane) {
  const isActive = usePaneValue(paneId, paneIsActive);
  const theme = useConfigStore((s) => s.theme);
  const themes = useConfigStore((s) => s.themes);
  const keymap = useConfigStore((s) => s.keymap);
  const animations = useConfigStore((s) => s.animations);
  const language = useConfigStore((s) => s.language);

  const { data: agents = NO_AGENTS } = useAgents();
  const touch = useTouch();

  const rows = useMemo(
    () => {
      const all = configRows({ theme, themes, keymap, animations, language }, agents);
      return touch ? all.filter((row) => row.kind !== "key") : all;
    },
    [theme, themes, keymap, animations, language, agents, touch],
  );

  return (
    <div
      className={`w-full h-full flex flex-col border pointer-coarse:border-0 p-4 text-sm pointer-coarse:p-0 pointer-coarse:*:first:px-4 transition-colors duration-75 ${
        isActive ? "border-b-accent" : "border-bg"
      }`}
    >
      <Breadcrumb paneId={paneId} />
      <ul className="flex-1 overflow-y-auto">
        {rows.map((row, i) => (
          <Fragment key={row.id}>
            {(i === 0 || sectionOf(rows[i - 1]) !== sectionOf(row)) && header(row, theme)}
            <ConfigRowView paneId={paneId} row={row} />
          </Fragment>
        ))}
      </ul>
    </div>
  );
}
