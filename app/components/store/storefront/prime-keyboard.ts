/**
 * Brings the on-screen keyboard up now, for a field that will only exist
 * after a navigation. iOS opens the keyboard for a focus made during a tap
 * and for no other, but lets focus move between fields once it is up: this
 * focuses a stand-in during the tap, and the real field takes over when its
 * page arrives. Call it from the tap's own handler.
 */
export function primeKeyboard() {
  const standIn = document.createElement("input");
  standIn.type = "search";
  standIn.tabIndex = -1;
  standIn.setAttribute("aria-hidden", "true");
  // 16px, or iOS zooms into it.
  standIn.style.cssText =
    "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;border:0;padding:0;font-size:16px";
  document.body.appendChild(standIn);
  standIn.focus({ preventScroll: true });
  const remove = () => standIn.remove();
  standIn.addEventListener("blur", remove, { once: true });
  // The page never came: give the keyboard back.
  window.setTimeout(remove, 4000);
}
