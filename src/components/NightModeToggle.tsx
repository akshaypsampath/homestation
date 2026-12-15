import { Box } from "@chakra-ui/react";
import { FaMoon, FaSun } from "react-icons/fa";
import { buttonColors } from "../services/device-api";

/**
 * Simple sun/moon toggle. Not wired to Chakra's/next-themes' color mode
 * system (that scaffolding -- src/components/ui/color-mode.tsx -- isn't
 * actually connected to a ThemeProvider anywhere in this app); this is a
 * plain local boolean in App.tsx, applied directly to this app's own
 * gradients/colors instead.
 */
export default function NightModeToggle({
  isDarkMode,
  onToggle,
}: {
  isDarkMode: boolean;
  onToggle: () => void;
}) {
  return (
    <Box
      as="button"
      onClick={onToggle}
      w="2.6em"
      h="2.6em"
      borderRadius="0.6em"
      bg={buttonColors(isDarkMode).bg}
      boxShadow={buttonColors(isDarkMode).shadow}
      flexShrink={0}
      transition="filter 0.15s ease"
      _hover={{ filter: "brightness(1.05)" }}
      color={isDarkMode ? "yellow.200" : "orange.400"}
      display="flex"
      alignItems="center"
      justifyContent="center"
      fontSize="1.1em"
      cursor="pointer"
      aria-label="Toggle night mode"
    >
      {isDarkMode ? <FaMoon /> : <FaSun />}
    </Box>
  );
}
