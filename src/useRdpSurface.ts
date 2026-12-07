import { useLayoutEffect, useRef, type RefObject } from "react";
import { request } from "./api";

// The ActiveX control is a sibling of the WebView. Hide it while web dialogs
// cover its rectangle, and send geometry in Windows client-area pixels.
export function useRdpSurface(surface: RefObject<HTMLDivElement | null>, id: string | null,
  fullscreen: boolean, toolbarRef: RefObject<HTMLDivElement | null>, onError: (error: unknown) => void) {
  const queue = useRef(Promise.resolve());
  const report = useRef(onError);
  report.current = onError;
  useLayoutEffect(() => {
    const node = surface.current;
    if (!id || !node) return;
    const toolbarNode = fullscreen ? toolbarRef.current : null;
    let live = true;
    let frame = 0;
    let previous = "";
    function update() {
      const box = node!.getBoundingClientRect();
      const scale = window.devicePixelRatio || 1;
      const width = Math.round(box.width * scale), height = Math.round(box.height * scale);
      const x = Math.round(box.left * scale), y = Math.round(box.top * scale);
      const control = toolbarNode?.getBoundingClientRect();
      const toolbar = control && {
        x: Math.floor(control.left * scale), y: Math.floor(control.top * scale),
        width: Math.ceil(control.right * scale) - Math.floor(control.left * scale),
        height: Math.ceil(control.bottom * scale) - Math.floor(control.top * scale),
      };
      const covered = document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], .session-sidebar-backdrop');
      const show = !document.hidden && !covered && width > 0 && height > 0 &&
        box.left >= -0.5 && box.top >= -0.5 && box.bottom <= innerHeight + 1 && box.right <= innerWidth + 1;
      const key = show ? [x,y,width,height,innerWidth,innerHeight,toolbar?.x,toolbar?.y,
        toolbar?.width,toolbar?.height].join(",") : "hidden";
      if (key === previous) return;
      previous = key;
      queue.current = queue.current.then(async () => {
        if (!live || previous !== key) return;
        if (show) await request("rdp_present", {id, x, y, width, height, ...(toolbar && {toolbar})});
        else await request("rdp_hide", {id});
      }).catch(error => { if (live) report.current(error); });
    }
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(node);
    if (toolbarNode) resize.observe(toolbarNode);
    const overlays = new MutationObserver(schedule);
    overlays.observe(document.body, {subtree:true, childList:true});
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      resize.disconnect();
      overlays.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      document.removeEventListener("visibilitychange", update);
      queue.current = queue.current.then(() => request("rdp_hide", {id})).then(() => {}).catch(() => {});
    };
  }, [id, surface, fullscreen, toolbarRef]);
}
