import { Fragment, memo, useCallback, useMemo, useRef } from "react";
import { availableKeys, type AvailableBinding, type Keymap } from "../../lib/keymap/registry";
import { useConfigStore } from "../../lib/config/store";
import { queryContext } from "../../lib/keymap/context";
import { useUiStore, type UiState } from "../../stores/ui";
import { useCachedSelector } from "../../hooks/usePane";
import { useResizeAnimation } from "../../hooks/useResizeAnimation";
import KeySequenceIndicator from "./keySequenceIndicator";
import { t } from "../../lib/i18n";

const NO_HINTS: AvailableBinding[] = [];
const GROUP_ORDER = ["nav", "item", "pane", "prompt", "misc"] as const;

const selectHints = (s: UiState, _keymap: Keymap): AvailableBinding[] => {
  if (!s.showHint) return NO_HINTS;
  const pane = s.panes.find((p) => p.id === s.activePaneId);
  if (!pane) return NO_HINTS;
  return availableKeys(queryContext(s, pane)).filter((k) => {
    if (s.currentKeySeq === "") return true;
    const prefixTokens = s.currentKeySeq.split(" ");
    return k.keys.some((key) => {
      const tokens = key.split(" ");
      if (tokens.length < prefixTokens.length) return false;
      return prefixTokens.every((p, i) => tokens[i] === p);
    });
  });
};

const sameHints = (a: AvailableBinding[], b: AvailableBinding[]) =>
  a.length === b.length &&
  a.every(
    (x, i) =>
      x.binding.id === b[i].binding.id &&
      x.keys.length === b[i].keys.length &&
      x.keys.every((k, j) => k === b[i].keys[j]),
  );

const replaceArrows = (t: string) => {
  if (t !== undefined && t !== null)
    return t
      .replace(/arrowleft/gi, "\u2190")
      .replace(/arrowup/gi, "\u2191")
      .replace(/arrowright/gi, "\u2192")
      .replace(/arrowdown/gi, "\u2193");
};

function groupBy<T>(items: Array<T>, field: keyof T): Record<string, Array<T>> {
  const s: Record<string, Array<T>> = {};

  items.forEach((i) => {
    const value = i[field];
    if (typeof value === "string") {
      if (s[value] === undefined) {
        s[value] = [i];
      } else {
        s[value].push(i);
      }
    }
  });

  return s;
}

function HintComponent() {
  const showHint = useUiStore((s) => s.showHint);
  const keymap = useConfigStore((s) => s.keymap);
  const select = useCallback((s: UiState) => selectHints(s, keymap), [keymap]);
  const hints = useCachedSelector(select, sameHints, NO_HINTS);
  const hintsGrouped = useMemo(() => groupBy(hints, "group"), [hints]);
  const currentKeySeq = useUiStore((s) => s.currentKeySeq);

  const boxRef = useRef<HTMLDivElement>(null);
  useResizeAnimation(boxRef, [hints, showHint]);

  if (!showHint) return null;

  return (
    <div className="absolute bottom-0 right-2.5 flex flex-row items-end justify-end p-2">
      <div ref={boxRef} className="flex flex-col w-fit bg-bg-soft/90 px-2 rounded-md border border-accent/20 animate-hint-in">
        <KeySequenceIndicator />
        {GROUP_ORDER.filter((g) => hintsGrouped[g]).map((g) => (
          <Fragment key={g}>
            <span className="my-1 text-fg-dim border-b border-accent/10">{t(`hint.${g}`)}</span>

            {hintsGrouped[g].map((h) => (
              <span key={h.binding.id} className="flex flex-row justify-between gap-5 text-sm">
                <span>
                  {h.keys
                    .map((k) => k.split(" ").map((t) => replaceArrows(t)))
                    .map((tokens, index) => {
                      const prefixTokens = currentKeySeq.split(" ");
                      return (
                        <Fragment key={`${h.binding.id}-${index}`}>
                          {tokens.map((token, tokenIndex) => {
                            return (
                              <span
                                key={`${token}-${index}-${tokenIndex}`}
                                className={`${token === prefixTokens[tokenIndex] ? "text-accent" : ""}`}
                              >
                                {token}
                              </span>
                            );
                          })}

                          {index !== h.keys.length - 1 && <>/</>}
                        </Fragment>
                      );
                    })}
                </span>
                <span>{t(h.binding.description)}</span>
              </span>
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

const Hint = memo(HintComponent);
export default Hint;
