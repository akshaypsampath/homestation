import { Box, Flex, HStack, Text, VStack } from "@chakra-ui/react";
import { DateTime } from "luxon";
import type { ReactNode } from "react";
import { FaClock, FaMicrophone, FaMusic, FaRegLightbulb, FaTv } from "react-icons/fa";
import DeviceControls from "./DeviceControls";
import LightControls from "./LightControls";
import NightModeToggle from "./NightModeToggle";
import NowPlayingCard from "./NowPlayingCard";
import OpenMicsToday from "./OpenMicsToday";
import RadioPanel from "./RadioPanel";
import RightNowTomorrowToggle, { type ViewMode } from "./RightNowTomorrowToggle";
import Weather from "./Weather";
import WeeklyForecast from "./WeeklyForecast";

/**
 * The dashboard on a phone (screens under 700px wide, e.g. over Tailscale):
 * one scrolling column of cards. Each card has a small icon + caps title with
 * a hairline under it, matching the 7-day forecast's own header.
 */
// Defined outside PhoneLayout on purpose: a component declared inside it would
// be a new type every clock tick, remounting every card (and wiping the
// YouTube link box mid-typing).
function Card({
  dark,
  title,
  icon,
  children,
  p = "14px",
  h,
}: {
  dark: boolean;
  title?: string;
  icon?: ReactNode;
  children: ReactNode;
  p?: string;
  h?: string;
}) {
  return (
    <Box
      bg={dark ? "#1a1d24" : "white"}
      borderRadius="20px"
      boxShadow={dark ? "none" : "0 1px 3px rgba(0,0,0,0.06)"}
      overflow="hidden"
      h={h}
      display="flex"
      flexDirection="column"
    >
      {title && (
        <HStack
          spacing="6px"
          color={dark ? "whiteAlpha.600" : "gray.500"}
          fontSize="11px"
          fontWeight="semibold"
          letterSpacing="0.05em"
          lineHeight={1}
          mx="14px"
          pt="9px"
          pb="6px"
          borderBottom="1px solid"
          borderColor={dark ? "whiteAlpha.200" : "blackAlpha.100"}
        >
          {icon}
          <Text textTransform="uppercase">{title}</Text>
        </HStack>
      )}
      <Box p={p} pt={title && p !== "0" ? "8px" : undefined} flex={1} minH={0}>
        {children}
      </Box>
    </Box>
  );
}

export default function PhoneLayout({
  isDarkMode,
  mode,
  now,
  site,
  onToggleDarkMode,
  onToggleMode,
}: {
  isDarkMode: boolean;
  mode: ViewMode;
  now: DateTime;
  /**
   * "homestation": opened over Tailscale (hub-api answers) -- lights, TV & PC,
   * the radio as a remote for the TV, weather and mics.
   * "radio": the GitHub Pages copy -- the same page cut down to the player and
   * stations, playing on this device. null while still checking.
   */
  site: "homestation" | "radio" | null;
  onToggleDarkMode: () => void;
  onToggleMode: () => void;
}) {
  const pageBg = isDarkMode ? "#0d0f14" : "#f2f2f7";
  const muted = isDarkMode ? "whiteAlpha.600" : "gray.500";
  const isHome = site === "homestation";
  const isRadio = site === "radio";

  const day = mode === "tomorrow" ? now.plus({ days: 1 }) : now;

  return (
    <Box h="100%" overflowY="auto" overflowX="hidden" bg={pageBg} px="14px" pt="18px" pb="40px" textAlign="left">
      {/* On a wide screen (RadioPlayer on a laptop) the column stays phone-width, centred. */}
      <Box maxW="560px" mx="auto">
      <Flex align="center" justify="space-between" mb="16px" px="4px" minH="52px">
        <Box>
          {isHome && (
            <Text fontSize="13px" fontWeight="semibold" color={muted} textTransform="uppercase" letterSpacing="0.04em">
              {day.toFormat("cccc, LLL d")}
              {mode === "tomorrow" && " · Tomorrow"}
            </Text>
          )}
          <Text fontSize="34px" fontWeight="bold" lineHeight={1.05} letterSpacing="-0.01em">
            {isHome ? "HomeStation" : isRadio ? "RadioPlayer" : ""}
          </Text>
        </Box>
        <HStack spacing="8px">
          <NightModeToggle isDarkMode={isDarkMode} onToggle={onToggleDarkMode} />
          {isHome && <RightNowTomorrowToggle mode={mode} onToggle={onToggleMode} isDarkMode={isDarkMode} />}
        </HStack>
      </Flex>

      <VStack spacing="12px" align="stretch">
        {isHome && (
          <Card dark={isDarkMode} title="Bedroom lights" icon={<FaRegLightbulb />}>
            <LightControls isDarkMode={isDarkMode} phone />
          </Card>
        )}
        {isHome && (
          <Card dark={isDarkMode} title="TV & PC" icon={<FaTv />}>
            <DeviceControls isDarkMode={isDarkMode} phone />
          </Card>
        )}

        <Card dark={isDarkMode}>
          <NowPlayingCard isDarkMode={isDarkMode} />
        </Card>

        <Card dark={isDarkMode} title="Stations" icon={<FaMusic />} p="4px">
          <RadioPanel isDarkMode={isDarkMode} phone listenOnly={isRadio} />
        </Card>

        {isHome && (
          <>
            <Card dark={isDarkMode} title="Hourly" icon={<FaClock />} p="10px">
              <Box h="112px">
                <Weather isPortrait={true} isPhone mode={mode} isDarkMode={isDarkMode} />
              </Box>
            </Card>

            <Card dark={isDarkMode} p="0" h="318px">
              <WeeklyForecast isDarkMode={isDarkMode} isPhone />
            </Card>

            <Card dark={isDarkMode} title="Open mics" icon={<FaMicrophone />} p="0" h="420px">
              <Box h="100%">
                <OpenMicsToday isPortrait={true} mode={mode} isDarkMode={isDarkMode} />
              </Box>
            </Card>
          </>
        )}
      </VStack>
      </Box>
    </Box>
  );
}
