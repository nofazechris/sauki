/**
 * Keeps `el` on exactly the part of the screen that can be seen. Safari's bars and the keyboard
 * change that area, and Safari slides the whole page up for the keyboard and can leave it there.
 *
 *   --screen  height without the keyboard, so the keypad doesn't shrink while someone types
 *   --seen    height left above the keyboard, for the USSD alert
 *   --shift   how far Safari has slid the page
 *
 * Returns a function that stops it.
 */
export function fitToScreen(el: HTMLElement): () => void {
  const view = window.visualViewport;
  if (!view) return () => undefined;
  let width = 0;
  let full = 0;

  const fit = () => {
    if (view.scale > 1.01) return; // Zoomed in by hand: leave it alone.
    if (view.width !== width) {
      width = view.width;
      full = 0;
    }
    const typing = document.activeElement instanceof HTMLInputElement;
    if (!typing || view.height >= full) {
      full = view.height;
      if (window.scrollY !== 0 || view.offsetTop !== 0) window.scrollTo(0, 0);
    }
    el.style.setProperty("--screen", `${full}px`);
    el.style.setProperty("--seen", `calc(${view.height}px - env(safe-area-inset-top, 0px))`);
    el.style.setProperty("--shift", `${view.offsetTop}px`);
  };
  // Safari doesn't always say when the keyboard has gone, and it is still sliding away when a box
  // loses focus. So look again a moment after that, and after every tap.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settle = () => {
    clearTimeout(timer);
    timer = setTimeout(fit, 350);
  };

  fit();
  view.addEventListener("resize", fit);
  view.addEventListener("scroll", fit);
  document.addEventListener("focusout", settle);
  document.addEventListener("click", settle);
  return () => {
    clearTimeout(timer);
    view.removeEventListener("resize", fit);
    view.removeEventListener("scroll", fit);
    document.removeEventListener("focusout", settle);
    document.removeEventListener("click", settle);
  };
}
