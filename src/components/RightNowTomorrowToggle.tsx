import { Box, Text } from "@chakra-ui/react";
import { buttonColors } from "../services/device-api";

export type ViewMode = "now" | "tomorrow";

/**
 * Compact two-state toggle: stacked "Now" / "Tmrw" labels, the whole area is
 * one clickable button (not two separate buttons) to save header width. The
 * highlighted (active) row slides between top and bottom position.
 */
export default function RightNowTomorrowToggle({
  mode,
  onToggle,
  isDarkMode,
}: {
  mode: ViewMode;
  onToggle: () => void;
  isDarkMode: boolean;
}) {
  const activeBg = isDarkMode ? "gray.500" : "blue.300";
  // Same face and size as the other strip buttons (fontSize 1.1em makes 2.6em match theirs).
  const trackBg = buttonColors(isDarkMode).bg;
  const textColor = isDarkMode ? "white" : "gray.800";

  return (
    <Box
      as="button"
      onClick={onToggle}
      position="relative"
      fontSize="1.1em"
      flexShrink={0}
      w="2.6em"
      h="2.6em"
      borderRadius="0.6em"
      bg={trackBg}
      boxShadow={buttonColors(isDarkMode).shadow}
      overflow="hidden"
      aria-label={`Switch to ${mode === "now" ? "tomorrow" : "right now"} view`}
      cursor="pointer"
    >
      {/* Sliding highlight */}
      <Box
        position="absolute"
        top={mode === "now" ? "0" : "50%"}
        left="0"
        w="100%"
        h="50%"
        bg={activeBg}
        transition="top 0.2s ease"
        borderRadius="0.4em"
      />
      <Box position="relative" h="50%" display="flex" alignItems="center" justifyContent="center">
        <Text fontSize="0.55em" fontWeight={mode === "now" ? "bold" : "normal"} color={textColor} lineHeight={1}>
          Now
        </Text>
      </Box>
      <Box position="relative" h="50%" display="flex" alignItems="center" justifyContent="center">
        <Text fontSize="0.55em" fontWeight={mode === "tomorrow" ? "bold" : "normal"} color={textColor} lineHeight={1}>
          Tmrw
        </Text>
      </Box>
    </Box>
  );
}
