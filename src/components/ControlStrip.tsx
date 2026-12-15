import { Box, HStack, Text } from "@chakra-ui/react";
import { createContext, useContext, type ReactNode } from "react";

/**
 * Rounded strip holding a row of control buttons with a small two-line label
 * at its left -- shared by PC Settings, App Settings and the bedroom lights so
 * they look the same. Buttons inside are 2.6em squares (ControlButtons.tsx),
 * 6px apart; mirrored pairs sit 2px apart inside their own HStack.
 *
 * wrap (phone layout): the label goes on its own line above the buttons, the
 * buttons wrap onto as many lines as they need, and dividers are dropped (they
 * would land at the start of a wrapped line).
 *
 * The inline animation:none matters: the header row has className="marquee",
 * and App.css's ".marquee > div" slides every direct div child -- a Chakra
 * sx/class override loses to it on specificity, an inline style doesn't.
 */
export const STRIP_GAP = "6px";

const WrapContext = createContext(false);

export function ControlStrip({
  label,
  isDarkMode,
  bgGradient,
  children,
  fill = false,
  wrap = false,
}: {
  /** Two short lines, e.g. ["PC", "Settings"]. */
  label: [string, string];
  isDarkMode: boolean;
  bgGradient: string;
  children: ReactNode;
  /** Stretch to the full row width instead of hugging the buttons. */
  fill?: boolean;
  /** Phone layout: label on top, buttons wrap onto more lines. */
  wrap?: boolean;
}) {
  const labelStyle = {
    textTransform: "uppercase",
    fontWeight: "bold",
    letterSpacing: "0.08em",
    fontSize: "0.58em",
    color: isDarkMode ? "whiteAlpha.700" : "blackAlpha.600",
  } as const;

  if (wrap) {
    return (
      <Box
        borderRadius="1.1em"
        bgGradient={bgGradient}
        boxShadow="0 1px 3px rgba(0,0,0,0.12)"
        px="0.7em"
        pt="0.5em"
        pb="0.7em"
        role="group"
        aria-label={label.join(" ")}
      >
        <Text {...labelStyle} textAlign="left" mb="0.45em" pl="0.2em">
          {label.join(" ")}
        </Text>
        <WrapContext.Provider value={true}>
          <Box display="flex" flexWrap="wrap" gap={STRIP_GAP} alignItems="center">
            {children}
          </Box>
        </WrapContext.Provider>
      </Box>
    );
  }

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
      <Box flexShrink={0} pr="0.35em" textAlign="left" lineHeight={1.25} {...labelStyle}>
        <Text>{label[0]}</Text>
        <Text>{label[1]}</Text>
      </Box>
      {children}
    </HStack>
  );
}

/** Thin vertical rule between groups of buttons in a strip (hidden when the strip wraps). */
export function StripDivider({ isDarkMode }: { isDarkMode: boolean }) {
  const wrapped = useContext(WrapContext);
  if (wrapped) return null;
  return <Box w="1px" h="1.8em" flexShrink={0} bg={isDarkMode ? "whiteAlpha.300" : "blackAlpha.200"} />;
}
