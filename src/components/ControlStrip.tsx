import { Box, HStack, Text } from "@chakra-ui/react";
import type { ReactNode } from "react";

/**
 * Rounded strip holding a row of control buttons with a small two-line label
 * at its left -- shared by PC Settings, App Settings and the bedroom lights so
 * they look the same. Buttons inside are 2.6em squares (ControlButtons.tsx),
 * 6px apart; mirrored pairs sit 2px apart inside their own HStack.
 *
 * The inline animation:none matters: the header row has className="marquee",
 * and App.css's ".marquee > div" slides every direct div child -- a Chakra
 * sx/class override loses to it on specificity, an inline style doesn't.
 */
export const STRIP_GAP = "6px";

export function ControlStrip({
  label,
  isDarkMode,
  bgGradient,
  children,
  fill = false,
}: {
  /** Two short lines, e.g. ["PC", "Settings"]. */
  label: [string, string];
  isDarkMode: boolean;
  bgGradient: string;
  children: ReactNode;
  /** Stretch to the full row width instead of hugging the buttons. */
  fill?: boolean;
}) {
  return (
    <HStack
      spacing={STRIP_GAP}
      h="3.6em"
      px="0.7em"
      flexShrink={0}
      w={fill ? "100%" : undefined}
      borderRadius="1.1em"
      bgGradient={bgGradient}
      boxShadow="0 1px 3px rgba(0,0,0,0.12)"
      overflowX={fill ? "auto" : undefined}
      overflowY="hidden"
      style={{ animation: "none" }}
      role="group"
      aria-label={label.join(" ")}
    >
      <Box
        flexShrink={0}
        pr="0.35em"
        textAlign="left"
        textTransform="uppercase"
        fontWeight="bold"
        letterSpacing="0.08em"
        fontSize="0.58em"
        lineHeight={1.25}
        color={isDarkMode ? "whiteAlpha.700" : "blackAlpha.600"}
      >
        <Text>{label[0]}</Text>
        <Text>{label[1]}</Text>
      </Box>
      {children}
    </HStack>
  );
}

/** Thin vertical rule between groups of buttons in a strip. */
export function StripDivider({ isDarkMode }: { isDarkMode: boolean }) {
  return <Box w="1px" h="1.8em" flexShrink={0} bg={isDarkMode ? "whiteAlpha.300" : "blackAlpha.200"} />;
}
