import { useRef } from "react";
import { FaPowerOff, FaTv, FaVolumeDown, FaVolumeMute, FaVolumeUp } from "react-icons/fa";
import { MdBrightnessHigh, MdBrightnessLow, MdTvOff } from "react-icons/md";
import { Box } from "@chakra-ui/react";
import { ActionButton, ButtonPair, FluidButtons, HoldButton } from "./ControlButtons";
import { StripDivider } from "./ControlStrip";
import { devicePost, useDeviceAvailable } from "../services/device-api";

/**
 * TV / volume / screen-brightness buttons: the contents of the header's PC
 * Settings strip. Each does the same thing
 * as its hotkey in Code\hotkeys\tv-hotkeys.ps1, via hub-api
 * (server/routes/device.js). Renders nothing where hub-api isn't serving the
 * page (GitHub Pages, vite dev), same as WindowControls.
 */
export default function DeviceControls({ isDarkMode, phone = false }: { isDarkMode: boolean; phone?: boolean }) {
  const available = useDeviceAvailable();
  // Each brightness step spawns a short helper on the server; while holding the
  // button, skip ticks until the last one lands rather than piling them up.
  const brightnessBusy = useRef(false);

  if (!available) return null;

  const stepBrightness = (dir: "up" | "down") => {
    if (brightnessBusy.current) return;
    brightnessBusy.current = true;
    devicePost(`brightness/${dir}`)
      .catch((err) => console.error(err))
      .then(() => {
        brightnessBusy.current = false;
      });
  };

  const stepVolume = (dir: "up" | "down") => devicePost(`volume/${dir}`).catch((err) => console.error(err));

  const divider = phone ? null : <StripDivider isDarkMode={isDarkMode} />;
  // Each minus/plus pair is a mirrored pill: rounded outer ends, a thin gap down the middle.
  const volume = (
    <>
      <ButtonPair>
        <HoldButton label="Volume down" side="left" onStep={() => stepVolume("down")} isDarkMode={isDarkMode}>
          <FaVolumeDown />
        </HoldButton>
        <HoldButton label="Volume up" side="right" onStep={() => stepVolume("up")} isDarkMode={isDarkMode}>
          <FaVolumeUp />
        </HoldButton>
      </ButtonPair>
      <ActionButton label="Mute" action={() => devicePost("volume/mute")} isDarkMode={isDarkMode}>
        <FaVolumeMute />
      </ActionButton>
    </>
  );
  const brightness = (
    <ButtonPair>
      <HoldButton label="Brightness down" side="left" onStep={() => stepBrightness("down")} isDarkMode={isDarkMode}>
        <MdBrightnessLow />
      </HoldButton>
      <HoldButton label="Brightness up" side="right" onStep={() => stepBrightness("up")} isDarkMode={isDarkMode}>
        <MdBrightnessHigh />
      </HoldButton>
    </ButtonPair>
  );
  const tvOn = (
    <ActionButton label="TV on (HDMI 3)" action={() => devicePost("tv/on")} isDarkMode={isDarkMode}>
      <FaTv />
    </ActionButton>
  );
  const tvOff = (
    <ActionButton label="TV off" action={() => devicePost("tv/off")} isDarkMode={isDarkMode}>
      <FaPowerOff />
    </ActionButton>
  );
  // The Roku's own "Turn display off": picture off, sound keeps playing.
  const displayOff = (
    <ActionButton label="TV display off (sound stays on)" action={() => devicePost("tv/display-off")} isDarkMode={isDarkMode}>
      <MdTvOff />
    </ActionButton>
  );

  // Kiosk strip: volume first (it sits beside the App Settings strip's radio
  // volume), then brightness, then TV power.
  // Phone: power off, TV on (HDMI 3), brightness, then volume.
  const buttons = phone ? (
    <>
      {tvOff}
      {displayOff}
      {tvOn}
      {brightness}
      {volume}
    </>
  ) : (
    <>
      {volume}
      {divider}
      {brightness}
      {divider}
      {tvOn}
      {tvOff}
      {displayOff}
    </>
  );

  // Phone: all eight on one even row (the pairs span two columns each).
  return phone ? (
    <FluidButtons value={true}>
      <Box display="grid" gridTemplateColumns="repeat(8, minmax(0, 1fr))" gap="6px" role="group" aria-label="PC Settings">
        {buttons}
      </Box>
    </FluidButtons>
  ) : (
    buttons
  );
}
