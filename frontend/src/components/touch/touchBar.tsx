import { useState } from "react";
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
import { useUndoStore } from "../../lib/undo";
import BarButton from "./barButton";
import MarkedBar from "./markedBar";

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

const selectMarked = (s: UiState) => {
  const pane = activePane(s);
  return pane?.type === "list" ? pane.markedGuids.size : 0;
};

const selectRow = (s: UiState) => {
  const pane = activePane(s);
  return pane && "selectedRow" in pane ? pane.selectedRow : null;
};

export default function TouchBar() {
  const type = useUiStore(selectType);
  const chips = useUiStore(selectChips);
  const typing = useUiStore((s) => s.mode === "insert");
  const nested = useUiStore((s) => s.panes.length > 1);
  const inGroup = useUiStore(selectInGroup);
  const filtered = useUiStore(selectFiltered);
  const marked = useUiStore(selectMarked);
  const canUndo = useUndoStore((s) => s.removals > 0);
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

  return (
    <div
      data-testid="touch-bar"
      className="flex shrink-0 flex-row border-t border-border bg-bg-soft pb-[env(safe-area-inset-bottom)]"
    >
      {typing ? (
        <>
          <BarButton label={t("touch.cancel")} onTap={cancelTyping}>
            {t("touch.cancel")}
          </BarButton>
          {chips.map((chip) => (
            <BarButton key={chip} label={chip} tone="text-lg text-tag" onTap={() => (chip === TAG_MODIFIER ? insertTag() : insertText(chip))}>
              {chip}
            </BarButton>
          ))}
          <BarButton label={t("touch.done")} tone="text-accent" onTap={confirmTyping}>
            {t("touch.done")}
          </BarButton>
        </>
      ) : marked > 0 ? (
        <MarkedBar count={marked} />
      ) : (
        <>
          {nested && (
            <BarButton label={t("touch.back")} onTap={leaveTopPane}>
              ‹ {t("touch.back")}
            </BarButton>
          )}
          {token && (
            <BarButton label={t("touch.copyToken")} tone="text-accent" onTap={() => void copyToken()}>
              {copiedToken === token ? t("touch.copied") : t("touch.copyToken")}
            </BarButton>
          )}
          {agentGuid && (
            <BarButton label={t("touch.revoke")} tone="text-danger" onTap={revokeAgent}>
              {confirming ? t("touch.confirmRevoke") : t("touch.revoke")}
            </BarButton>
          )}
          {type === "list" && (
            <>
              {inGroup && (
                <BarButton label={t("touch.details")} onTap={openGroupDetail}>
                  {t("touch.details")}
                </BarButton>
              )}
              {canUndo && (
                <BarButton label={t("touch.undo")} tone="text-high" onTap={() => void getItemActions().undo()}>
                  {t("touch.undo")}
                </BarButton>
              )}
              {filtered ? (
                <BarButton label={t("touch.clear")} onTap={() => useUiStore.getState().escape()}>
                  {t("touch.clear")}
                </BarButton>
              ) : (
                <BarButton label={t("touch.commands")} onTap={() => startPrompt(":")}>
                  :
                </BarButton>
              )}
              <BarButton label={t("touch.newItem")} tone="text-accent" onTap={() => startPrompt(":create ")}>
                + {t("touch.new")}
              </BarButton>
            </>
          )}
          {type === "detail" && (
            <>
              <BarButton label={t("pane.history")} onTap={() => useUiStore.getState().openHistory()}>
                {t("pane.history")}
              </BarButton>
              <BarButton label={t("touch.delete")} tone="text-danger" onTap={() => void deleteOpenItem()}>
                {t("touch.delete")}
              </BarButton>
            </>
          )}
        </>
      )}
    </div>
  );
}
