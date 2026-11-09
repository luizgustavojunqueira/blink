import { TAG_MODIFIER } from "../modifiers/delimiters";
import { extractDelimited } from "../modifiers/extract";
import { normalizeTagText } from "./normalizeTagText";

export const formatTagText = (tags: string[]) => tags.map((tag) => `${TAG_MODIFIER}${tag}`).join(" ");

export const parseTagText = (text: string) => extractDelimited(normalizeTagText(text), TAG_MODIFIER).values;
