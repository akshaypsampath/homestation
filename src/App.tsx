import './App.css'
import { Box, Center, Flex, Heading, HStack, Spacer, VStack } from "@chakra-ui/react"
import {DateTime} from 'luxon'
import { useState, useEffect } from 'react'
import Weather from './components/Weather'
import Calendar from './components/Calendar'
import RadioPlayer from './components/RadioPlayer'
import TodoList from './components/TodoList'
import OpenMicsToday from './components/OpenMicsToday'
import RightNowTomorrowToggle, { type ViewMode } from './components/RightNowTomorrowToggle'
import NightModeToggle from './components/NightModeToggle'
import WindowControls from './components/WindowControls'
import DeviceControls from './components/DeviceControls'
import LightControls from './components/LightControls'
import { useHubStatus } from './services/device-api'
import WeeklyForecast from './components/WeeklyForecast'
import PlayerProvider from './components/PlayerProvider'
import RadioPanel from './components/RadioPanel'
import RadioVolume from './components/RadioVolume'
import { ControlStrip, StripDivider } from './components/ControlStrip'
import PhoneLayout from './components/PhoneLayout'
import Notes from './components/Notes'

// Calendar and TODO list are hidden for now, not deleted: flip these back to
// true to show them again. While the calendar is hidden its box holds the
// radio panel (which also carries the Google sign-in button the calendar's
// header used to have -- the mic list needs it).
const SHOW_CALENDAR = false
const SHOW_TODO = false


// After 9pm, default the Right Now/Tomorrow toggle to "tomorrow" -- this is
// just the starting default (e.g. on load/reload), not a forced override of
// whatever the viewer toggles it to afterward.
function getDefaultMode(): ViewMode {
  return DateTime.now().hour >= 21 ? 'tomorrow' : 'now';
}

// Day/night follows the device's own light/dark setting (Windows' app mode on
// the kiosk, the phone's appearance setting on a phone), and changes with it.
// The sun/moon button flips it until the device setting next changes.
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)')
const ON_THIS_PC = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)

function App() {
  const isPortrait = window.innerHeight > window.innerWidth;
  // Phones (e.g. over Tailscale) get their own scrolling, single-column layout.
  const isPhone = window.innerWidth < 700;
  const [currentTime, setCurrentTime] = useState(DateTime.now());
  const [mode, setMode] = useState<ViewMode>(getDefaultMode);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(darkQuery.matches);
  useEffect(() => {
    const follow = (e: MediaQueryListEvent) => setIsDarkMode(e.matches);
    darkQuery.addEventListener('change', follow);
    return () => darkQuery.removeEventListener('change', follow);
  }, []);
  // Light buttons only exist where hub-api serves the page (not GitHub Pages / vite dev).
  // null while still checking.
  const hubStatus = useHubStatus();
  const hasDeviceControls = hubStatus === true;

  // Update time every 30 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(DateTime.now());
    }, 1000*30);

    return () => clearInterval(interval);
  }, []);

  const toggleMode = () => setMode((m) => (m === 'now' ? 'tomorrow' : 'now'));
  const toggleDarkMode = () => setIsDarkMode((d) => !d);

  // Explicit in both modes (not "undefined" for light) -- index.css's :root
  // background depends on the OS's prefers-color-scheme, which could
  // resolve dark even while this app is in day mode, leaving gaps (like the
  // 3vh header buffer) mismatched against the rest of the light-mode UI.
  const pageBg = isDarkMode ? '#0d0f14' : '#ffffff';
  const CREAM = '#f3ead9';
  // Cascades to every Text/Heading in the tree that doesn't set its own
  // color, so "black/gray in day mode" flips to cream in night mode without
  // having to touch every component individually. Set explicitly (not just
  // in dark mode) so it doesn't depend on the OS's prefers-color-scheme.
  const pageTextColor = isDarkMode ? CREAM : 'gray.800';
  const headingColor = isDarkMode ? CREAM : undefined;
  const calendarBoxGradient = isDarkMode ? 'linear(to-t, gray.700, purple.900)' : 'linear(to-t, blue.200, pink.200)';
  const radioBoxGradient = isDarkMode ? 'linear(to-t, gray.800, gray.700)' : 'linear(to-t, blue.100, gray.400)';
  const listBoxGradient = isDarkMode ? 'linear(to-t, gray.800, blue.900)' : 'linear(to-t, blue.100, blue.200)';
  const weatherBg = isDarkMode ? 'gray.900' : 'white.100';

  console.log("isPortrait: ", isPortrait);

  // Top row: App Settings, then PC Settings (its volume buttons sit right
  // beside the radio volume), then the date and time. ControlStrip sets the
  // inline animation:none these need inside the "marquee" header row.
  const headerStrips = (
    <HStack spacing={3} flexShrink={0} style={{ animation: 'none' }}>
      <ControlStrip label={['App', 'Settings']} isDarkMode={isDarkMode} bgGradient={radioBoxGradient}>
        <NightModeToggle isDarkMode={isDarkMode} onToggle={toggleDarkMode} />
        <RightNowTomorrowToggle mode={mode} onToggle={toggleMode} isDarkMode={isDarkMode} />
        <StripDivider isDarkMode={isDarkMode} />
        <RadioVolume isDarkMode={isDarkMode} />
      </ControlStrip>
      {hasDeviceControls && (
        <ControlStrip label={['PC', 'Settings']} isDarkMode={isDarkMode} bgGradient={radioBoxGradient}>
          <DeviceControls isDarkMode={isDarkMode} />
        </ControlStrip>
      )}
    </HStack>
  );

  return (
    // overflow="hidden" isn't just cosmetic here: without it, the header
    // row's mt="3vh" margin-collapses straight through this Box (no
    // border/padding to stop it) and pushes the whole Box down within
    // #root instead of staying inside it -- revealing #root's transparent
    // background (-> body's forced-white background) above it, regardless
    // of dark mode. This is what looked like a "gray buffer" bug.
    <PlayerProvider>
    <Box w="100%" h="100%" bg={pageBg} color={pageTextColor} overflow="hidden">
    <WindowControls isDarkMode={isDarkMode} />
    {
    // The phone page on phones; also the GitHub Pages copy at any size (it's the
    // radio-only RadioPlayer site there). Away from this PC, show it while hub-api
    // is still being checked, so the full dashboard never flashes on GitHub Pages.
    isPhone || hubStatus === false || (hubStatus === null && !ON_THIS_PC) ? (
      <PhoneLayout
        isDarkMode={isDarkMode}
        mode={mode}
        now={currentTime}
        site={hubStatus === null ? null : hubStatus ? 'homestation' : 'radio'}
        onToggleDarkMode={toggleDarkMode}
        onToggleMode={toggleMode}
      />
    ) : isPortrait ? (
      <>
        <Flex w="100%" justifyContent="space-between" alignItems="center" gap={4} px={4} py={2} mt="3vh" className="marquee" >
          {headerStrips}
          <Heading color={headingColor}>{(mode === 'tomorrow' ? currentTime.plus({ days: 1 }) : currentTime).toLocaleString(DateTime.DATE_MED_WITH_WEEKDAY)}</Heading>
          <Heading color="red">{currentTime.toLocaleString(DateTime.TIME_SIMPLE)}</Heading>
        </Flex>
        {hasDeviceControls && <Box mb={2}><LightControls isDarkMode={isDarkMode} bgGradient={radioBoxGradient}/></Box>}
        <Center w="100%" h="15vh" borderRadius={30} overflow="hidden" bg={weatherBg}><Weather isPortrait={true} mode={mode} isDarkMode={isDarkMode}/></Center>
        <Flex w="100%" mt={2}>
          <VStack w="100%">
            <Box  w="98%" h="49vh" borderRadius={30} overflow="hidden" bgGradient={calendarBoxGradient}>{SHOW_CALENDAR ? <Calendar isPortrait={true} mode={mode}/> : <RadioPanel isDarkMode={isDarkMode} />}</Box>
            <Box  w="98%" h="20vh" borderRadius={30} bgGradient={radioBoxGradient}><RadioPlayer isPortrait={true}/></Box>

          </VStack>
          <Spacer />
          <VStack w="100%">
            {/* Mic list in the TODO slot, weekly forecast in the mic list's old slot. */}
            <Box  w="98%" h="24.5vh" borderRadius={30} bgGradient={listBoxGradient}>{SHOW_TODO ? <TodoList isPortrait={true} isDarkMode={isDarkMode}/> : <OpenMicsToday isPortrait={true} mode={mode} isDarkMode={isDarkMode}/>}</Box>
            <Box  w="98%" h="24.5vh" borderRadius={30} bgGradient={listBoxGradient}>{SHOW_TODO ? <OpenMicsToday isPortrait={true} mode={mode} isDarkMode={isDarkMode}/> : <WeeklyForecast isDarkMode={isDarkMode}/>}</Box>
            <Box  w="98%" h="20vh" borderRadius={30} bgGradient="linear(to-t, green.200, green.500)">Spotify</Box>
          </VStack>
        </Flex>
      </>
    ) : (
      <>
        <Flex w="100%" justifyContent="space-between" alignItems="center" gap={4} px={4} py={2} mt="3vh" className="marquee">
          {headerStrips}
          <Heading color={headingColor} fontSize="min(2.25rem, 2.1vw)" whiteSpace="nowrap">{(mode === 'tomorrow' ? currentTime.plus({ days: 1 }) : currentTime).toLocaleString(DateTime.DATE_MED_WITH_WEEKDAY)}</Heading>
          <Heading color="red" whiteSpace="nowrap">{currentTime.toLocaleString(DateTime.TIME_SIMPLE)}</Heading>
        </Flex>
        {hasDeviceControls && <Box mx={4}><LightControls isDarkMode={isDarkMode} bgGradient={radioBoxGradient}/></Box>}
        <Flex w="100%" alignItems="center" p={4} gap={4}>
          <Box  w="12vw" flexShrink={0} h="15vh" borderRadius={30} overflow="hidden" bgGradient={radioBoxGradient}><RadioPlayer isPortrait={false}/></Box>
          <Center flex={1} minW={0} h="15vh" borderRadius={30} overflow="hidden" bg={weatherBg}><Weather isPortrait={false} mode={mode} isDarkMode={isDarkMode}/></Center>
        </Flex>
        <Flex w="100%" mt={2} gap={4} px={4}>
          {/* Widths (px at 1280 wide, scaling with the screen): stations 255 (half its old 486, then 5% wider),
              notes 233, mics 365, 7-day 347 (5% under its old 365). */}
          <Box  flex="255.36 1 0" minW={0} h="57vh" borderRadius={30} overflow="hidden" bgGradient={calendarBoxGradient}>{SHOW_CALENDAR ? <Calendar isPortrait={false} mode={mode}/> : <RadioPanel isDarkMode={isDarkMode} />}</Box>
          {hasDeviceControls && <Box  flex="233.28 1 0" minW={0} h="57vh" borderRadius={30} overflow="hidden" bgGradient={listBoxGradient}><Notes isDarkMode={isDarkMode}/></Box>}
          {/* Mic list in the TODO slot, weekly forecast in the mic list's old slot. */}
          <Box  flex="364.8 1 0" minW={0} h="57vh" borderRadius={30} bgGradient={listBoxGradient}>{SHOW_TODO ? <TodoList isPortrait={false} isDarkMode={isDarkMode}/> : <OpenMicsToday isPortrait={false} mode={mode} isDarkMode={isDarkMode}/>}</Box>
          <Box  flex="346.56 1 0" minW={0} h="57vh" borderRadius={30} bgGradient={listBoxGradient}>{SHOW_TODO ? <OpenMicsToday isPortrait={false} mode={mode} isDarkMode={isDarkMode}/> : <WeeklyForecast isDarkMode={isDarkMode}/>}</Box>
        </Flex>
      </>
    )
    }
    </Box>
    </PlayerProvider>
  )
}

export default App
