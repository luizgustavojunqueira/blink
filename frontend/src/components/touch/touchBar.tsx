import { useState, type ReactNode } from "react";
import { useUiStore, type UiState } from "../../stores/ui";
import { getAppContext, getItemActions } from "../../lib/appContext";
import { t } from "../../lib/i18n";
import { COMMAND_PREFIX } from "../../lib/commands/registry";
import { copyText } from "../../lib/clipboard";
import { useAgentsStore } from "../../lib/config/agents";
import { AGENT_NEW_ROW_ID, agentRowId, parseRowId } from "../../lib/config/rowId";
import { DUE_MODIFIER, PRIORITY_MODIFIER, STATUS_MODIFIER, TAG_MODIFIER } from "../../lib/modifiers/delimiters";
import {
  cancelTyping,
  confirmTyping,
  deleteOpenItem,
  insertTag,
  insertText,
  openGroupDetail,
  startPrompt,
} from "../../lib/touchActions";
import { leaveTopPane } from "../../lib/touchHistory";

const PROMPT_CHIPS = [COMMAND_PREFIX, TAG_MODIFIER, PRIORITY_MODIFIER, STATUS_MODIFIER, DUE_MODIFIER];
const TAG_CHIPS = [TAG_MODIFIER];
const NO_CHIPS: string[] = [];

const activePane = (s: UiState) => s.panes.find((p) => p.id === s.activePaneId);

const selectType = (s: UiState) => activePane(s)?.type;

const selectChips = (s: UiState) => {
  const pane = activePane(s);
  if (pane?.type === "list") return PROMPT_CHIPS;
  return pane?.type === "detail" && pane.selectedField === "tags" ? TAG_CHIPS : NO_CHIPS;
};

const selectInGroup = (s: UiState) => {
  const pane = activePane(s);
  return pane?.type === "list" && pane.parentGuid !== null;
};

const selectFiltered = (s: UiState) => {
  const pane = activePane(s);
  return (
    pane?.type === "list" &&
    (pane.prompt !== "" || Object.entries(pane.filter).some(([k, v]) => k !== "parent_id" && v !== undefined))
  );
};

const selectRow = (s: UiState) => {
  const pane = activePane(s);
  return pane && "selectedRow" in pane ? pane.selectedRow : null;
};

interface IBarButton {
  label: string;
  onTap: () => void;
  tone?: string;
  children: ReactNode;
}

function BarButton({ label, onTap, tone = "text-fg-dim", children }: IBarButton) {
  return (
    <button
      type="button"
      aria-label={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onTap}
      className={`flex h-12 min-w-10 flex-auto items-center justify-center whitespace-nowrap px-2 text-sm select-none active:bg-bg-lighter ${tone}`}
    >
      {children}
    </button>
  );
}

export default function TouchBar() {
  const type = useUiStore(selectType);
  const chips = useUiStore(selectChips);
  const typing = useUiStore((s) => s.mode === "insert");
  const nested = useUiStore((s) => s.panes.length > 1);
  const inGroup = useUiStore(selectInGroup);
  const filtered = useUiStore(selectFiltered);
  const [canUndo, setCanUndo] = useState(false);
  const row = useUiStore(selectRow);
  const revealed = useAgentsStore((s) => s.revealed);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const token = revealed && row === agentRowId(revealed.guid) ? revealed.token : null;

  const [confirmingRow, setConfirmingRow] = useState<string | null>(null);
  const rowRef = type === "settings" ? parseRowId(row) : null;
  const agentGuid = rowRef?.kind === "agent" ? rowRef.guid : null;
  const confirming = confirmingRow !== null && confirmingRow === row;

  const revokeAgent = () => {
    if (!agentGuid) return;
    if (!confirming) return setConfirmingRow(row);
    setConfirmingRow(null);
    void getAppContext().config.removeAgent(agentGuid);
    const { activePaneId, selectRow: select } = useUiStore.getState();
    select(activePaneId, AGENT_NEW_ROW_ID);
  };

  const copyToken = async () => {
    if (token && (await copyText(token))) setCopiedToken(token);
  };

  const undo = () => {
    setCanUndo(false);
    void getItemActions().undo();
  };

  const remove = () => {
    setCanUndo(true);
    void deleteOpenItem();
  };

  return (
    <div
      data-testid="touch-bar"
      className="flex shrink-0 flex-row border-t border-border bg-bg-soft pb-[env(safe-area-inset-bottom)]"
    >
      {typing ? (
        <>
          <BarButton label={t("cancel")} onTap={cancelTyping}>
            {t("cancel")}
          </BarButton>
          {chips.map((chip) => (
            <BarButton key={chip} label={chip} tone="text-lg text-tag" onTap={() => (chip === TAG_MODIFIER ? insertTag() : insertText(chip))}>
              {chip}
            </BarButton>
          ))}
          <BarButton label={t("done")} tone="text-accent" onTap={confirmTyping}>
            {t("done")}
          </BarButton>
        </>
      ) : (
        <>
          {nested && (
            <BarButton label={t("back")} onTap={leaveTopPane}>
              ‹ {t("back")}
            </BarButton>
          )}
          {token && (
            <BarButton label={t("copy token")} tone="text-accent" onTap={() => void copyToken()}>
              {copiedToken === token ? t("copied") : t("copy token")}
            </BarButton>
          )}
          {agentGuid && (
            <BarButton label={t("revoke")} tone="text-danger" onTap={revokeAgent}>
              {confirming ? t("confirm revoke") : t("revoke")}
            </BarButton>
          )}
          {type === "list" && (
            <>
              {inGroup && (
                <BarButton label={t("details")} onTap={openGroupDetail}>
                  {t("details")}
                </BarButton>
              )}
              {canUndo && (
                <BarButton label={t("undo")} tone="text-high" onTap={undo}>
                  {t("undo")}
                </BarButton>
              )}
              {filtered ? (
                <BarButton label={t("clear")} onTap={() => useUiStore.getState().escape()}>
                  {t("clear")}
                </BarButton>
              ) : (
                <BarButton label={t("commands")} onTap={() => startPrompt(":")}>
                  :
                </BarButton>
              )}
              <BarButton label={t("new item")} tone="text-accent" onTap={() => startPrompt(":create ")}>
                + {t("new")}
              </BarButton>
            </>
          )}
          {type === "detail" && (
            <>
              <BarButton label={t("history")} onTap={() => useUiStore.getState().openHistory()}>
                {t("history")}
              </BarButton>
              <BarButton label={t("delete")} tone="text-danger" onTap={remove}>
                {t("delete")}
              </BarButton>
            </>
          )}
        </>
      )}
    </div>
  );
}
