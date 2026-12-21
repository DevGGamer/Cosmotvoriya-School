import { useEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/**
 * A new page opens from its top: without this the browser keeps the previous page's scroll,
 * so a course opened from the middle of the landing showed up near its bottom.
 * Back/forward (POP) and links to an anchor (#section) are left alone.
 */
const ScrollToTop = () => {
  const { pathname, hash } = useLocation();
  const type = useNavigationType();
  useEffect(() => {
    if (type === "POP" || hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname, hash, type]);
  return null;
};

export default ScrollToTop;
