import { Box } from "@chakra-ui/react";
import { DateTime } from "luxon";
import type { ViewMode } from "./RightNowTomorrowToggle";

const MICS_URL = "https://akshaypsampath.github.io/nyc-open-mics/index.html";

// How wide this browser's scrollbars are (0 on phones, where they float).
const SCROLLBAR_PX = (() => {
  const el = document.createElement("div");
  el.style.cssText = "position:absolute;visibility:hidden;width:100px;height:100px;overflow:scroll";
  document.documentElement.appendChild(el);
  const width = el.offsetWidth - el.clientWidth;
  el.remove();
  return width;
})();

/** The Eye Candy Open Mics site, opened on today's list (tomorrow's in "tomorrow" mode). */
export default function OpenMicsToday({ isPortrait, mode = 'now', isDarkMode = false }: { isPortrait: boolean; mode?: ViewMode; isDarkMode?: boolean }) {
  // The site goes by New York's date, so this does too. App re-renders every
  // 30s, so the day rolls over by itself at midnight.
  const day = DateTime.now().setZone('America/New_York').plus({ days: mode === 'tomorrow' ? 1 : 0 }).setLocale('en').toFormat('cccc').toLowerCase();

  // Zoomed out so more mics fit; a little less on the phone, to keep its buttons easy to tap.
  const zoom = isPortrait ? 0.8 : 0.7;

  // The site has a different background colour each day. Drop the colour and
  // brighten until that background is pure white (all seven get there), then
  // blend it away so the panel's own background shows: black text by day,
  // inverted to white by night.
  const look = isDarkMode
    ? { filter: 'grayscale(1) brightness(1.7) invert(1)', mixBlendMode: 'screen' as const }
    : { filter: 'grayscale(1) brightness(1.7)', mixBlendMode: 'multiply' as const };

  // Crop the site's own title off the top. Its style.css makes the title's
  // height (page width - 32px) / 9.8 * 0.9, plus 34px of spacing (16 of it kept).
  // A % margin goes by the panel's width, so this holds at any size.
  const perPx = 0.9 / 9.8;
  const crop = `calc(-${perPx * 100}% - ${zoom * (18 + perPx * (SCROLLBAR_PX - 32))}px)`;

  return (
    <Box position="relative" w="100%" h="100%" borderRadius="inherit" overflow="hidden">
      <Box position="absolute" inset={0} mt={crop}>
      {/* Keyed by day: a new day loads the page afresh, with the latest list.
          Its scrollbar hangs past the edge, hidden like the other panels'; it still scrolls. */}
      <iframe
        key={day}
        src={`${MICS_URL}#${day}`}
        title="NYC open mics"
        style={{ display: 'block', width: `calc(${100 / zoom}% + ${SCROLLBAR_PX}px)`, maxWidth: 'none', height: `${100 / zoom}%`, border: 0, transform: `scale(${zoom})`, transformOrigin: '0 0', ...look }}
      />
      </Box>
    </Box>
  );
}
