function copyWithSelection(text: string) {
  const previous = document.activeElement;
  const el = document.createElement("textarea");
  el.value = text;
  el.readOnly = true;
  el.style.cssText = "position:fixed;top:0;opacity:0";
  document.body.append(el);
  el.select();
  const copied = document.execCommand("copy");
  el.remove();
  if (previous instanceof HTMLElement) previous.focus();
  return copied;
}

export async function copyText(text: string): Promise<boolean> {
  if (!navigator.clipboard) return copyWithSelection(text);
  return navigator.clipboard.writeText(text).then(
    () => true,
    () => copyWithSelection(text),
  );
}
