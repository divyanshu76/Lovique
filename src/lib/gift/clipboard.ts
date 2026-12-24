/**
 * Handing something over.
 *
 * The clipboard API is refused more often than people expect — on a page
 * served without https, inside another app's browser, when the tab has lost
 * focus — and a "Copy" that silently does nothing is worse than none. So there
 * is an older way behind it, and the caller is told whether either worked.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* fall through */
  }
  const holder = document.createElement("textarea");
  holder.value = text;
  holder.readOnly = true;
  holder.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
  document.body.append(holder);
  holder.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  holder.remove();
  return ok;
}

export const canShare = () => typeof navigator !== "undefined" && "share" in navigator;

/** The phone's own share sheet. True unless it is missing or broke. */
export async function shareLink(url: string, title: string): Promise<boolean> {
  try {
    await navigator.share({ title, url });
    return true;
  } catch (err) {
    // Closing the sheet without choosing is not a failure.
    return err instanceof DOMException && err.name === "AbortError";
  }
}
