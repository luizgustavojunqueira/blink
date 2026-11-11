import type { FC } from "react";
import { ItemList } from "../../components/itemList/itemList";
import type { PaneType } from "./types";
import ItemDetail from "../../components/itemDetail/itemDetail";
import ConfigPane from "../../components/config/configPane";
import ProfilePane from "../../components/profile/profilePane";
import HistoryPane from "../../components/history/historyPane";

export const paneRegistry: Record<PaneType, { Component: FC<{ paneId: string }> }> = {
  list: { Component: ItemList },
  detail: { Component: ItemDetail },
  settings: { Component: ConfigPane },
  profile: { Component: ProfilePane },
  history: { Component: HistoryPane },
};
