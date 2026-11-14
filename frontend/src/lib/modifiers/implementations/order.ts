import { ORDER_MODIFIER } from "../delimiters";
import type { CommandDefinition } from "../../commands/types";
import { t, type TextKey } from "../../i18n";
import { toPromptOption } from "../../promptOptions";
import { extractDelimited } from "../extract";
import {
  OrderCreated,
  OrderPriority,
  OrderStatus,
  OrderTitle,
  OrderUpdated,
  OrderDue,
} from "../../../types/backend";
import { VALID_ORDER_FIELDS } from "../../validator";

const BASE_ORDER_LIST: { name: string; description: TextKey; value: string }[] = [
  {
    name: "Title",
    description: "order.title",
    value: OrderTitle,
  },
  {
    name: "Status",
    description: "order.status",
    value: OrderStatus,
  },
  {
    name: "Priority",
    description: "order.priority",
    value: OrderPriority,
  },
  {
    name: "Created",
    description: "order.created",
    value: OrderCreated,
  },
  {
    name: "Updated",
    description: "order.updated",
    value: OrderUpdated,
  },
  {
    name: "Due",
    description: "order.due",
    value: OrderDue,
  },
];

const ORDER_LIST = [
  ...BASE_ORDER_LIST,
  ...BASE_ORDER_LIST.map((m) => ({
    ...m,
    name: `-${m.name}`,
    description: `${m.description}Desc` as TextKey,
    value: `-${m.value}`,
  })),
];

export const orderModifier: CommandDefinition = {
  id: ORDER_MODIFIER,
  displayName: ORDER_MODIFIER,
  description: "modifier.order",
  getOptions: (rawArgs) => {
    const filter = rawArgs.trim().toUpperCase();

    return ORDER_LIST.filter((o) => o.value.toUpperCase().includes(filter)).map((o) =>
      toPromptOption("ORDER", {
        name: o.name,
        description: t(o.description),
        value: o.value,
      }),
    );
  },
  extract: (raw) => extractDelimited(raw, ORDER_MODIFIER, VALID_ORDER_FIELDS),
};
