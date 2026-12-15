import { Box, HStack } from "@chakra-ui/react";
import { useEffect, useState } from "react";
import { FaMinus, FaTimes } from "react-icons/fa";

/**
 * Minimize / close buttons for the kiosk window, so Remote Desktop can get out
 * of the fullscreen dashboard. A page can't do this itself, so hub-api does it
 * (server/routes/window.js). Renders nothing where hub-api isn't serving the
 * page (GitHub Pages, vite dev).
 */
export default function WindowControls({ isDarkMode }: { isDarkMode: boolean }) {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    fetch("/window/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => setAvailable(body?.available === true))
      .catch(() => setAvailable(false));
  }, []);

  if (!available) return null;

  const send = (action: "minimize" | "close") => {
    fetch(`/window/${action}`, { method: "POST" })
      .then((res) => {
        if (!res.ok) console.error(`Window ${action} failed: ${res.status}`);
      })
      .catch((error) => console.error(`Window ${action} failed:`, error));
  };

  const buttonProps = {
    as: "button" as const,
    type: "button",
    w: "44px",
    h: "28px",
    borderRadius: "6px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    bg: isDarkMode ? "gray.700" : "gray.200",
    color: isDarkMode ? "gray.200" : "gray.700",
  };

  return (
    <HStack position="fixed" top="4px" right="8px" spacing={1} zIndex={2000}>
      <Box {...buttonProps} onClick={() => send("minimize")} aria-label="Minimize" title="Minimize" _hover={{ bg: "gray.400" }}>
        <FaMinus />
      </Box>
      <Box {...buttonProps} onClick={() => send("close")} aria-label="Close" title="Close dashboard" _hover={{ bg: "red.500", color: "white" }}>
        <FaTimes />
      </Box>
    </HStack>
  );
}
