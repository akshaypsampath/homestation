import { HStack } from "@chakra-ui/react";
import { useRef } from "react";
import { FaPowerOff, FaTv, FaVolumeDown, FaVolumeMute, FaVolumeUp } from "react-icons/fa";
import { MdBrightnessHigh, MdBrightnessLow } from "react-icons/md";
import { ActionButton, HoldButton } from "./ControlButtons";
import { StripDivider } from "./ControlStrip";
import { devicePost, useDeviceAvailable } from "../services/device-api";

/**
 * TV / volume / screen-brightness buttons: the contents of the header's PC
 * Settings strip. Each does the same thing
 * as its hotkey in Code\hotkeys\tv-hotkeys.ps1, via hub-api
 * (server/routes/device.js). Renders nothing where hub-api isn't serving the
 * page (GitHub Pages, vite dev), same as WindowControls.
 */
export default function DeviceControls({ isDarkMode }: { isDarkMode: boolean }) {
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

  // Order: volume first (it sits beside the App Settings strip's radio volume),
  // then brightness, then TV power.
  return (
    <>
      {/* Each minus/plus pair is a mirrored pill: rounded outer ends, a thin gap down the middle. */}
      <HStack spacing="2px" flexShrink={0}>
        <HoldButton label="Volume down" side="left" onStep={() => stepVolume("down")} isDarkMode={isDarkMode}>
          <FaVolumeDown />
        </HoldButton>
        <HoldButton label="Volume up" side="right" onStep={() => stepVolume("up")} isDarkMode={isDarkMode}>
          <FaVolumeUp />
        </HoldButton>
      </HStack>
      <ActionButton label="Mute" action={() => devicePost("volume/mute")} isDarkMode={isDarkMode}>
        <FaVolumeMute />
      </ActionButton>
      <StripDivider isDarkMode={isDarkMode} />
      <HStack spacing="2px" flexShrink={0}>
        <HoldButton label="Brightness down" side="left" onStep={() => stepBrightness("down")} isDarkMode={isDarkMode}>
          <MdBrightnessLow />
        </HoldButton>
        <HoldButton label="Brightness up" side="right" onStep={() => stepBrightness("up")} isDarkMode={isDarkMode}>
          <MdBrightnessHigh />
        </HoldButton>
      </HStack>
      <StripDivider isDarkMode={isDarkMode} />
      <ActionButton label="TV on (HDMI 3)" action={() => devicePost("tv/on")} isDarkMode={isDarkMode}>
        <FaTv />
      </ActionButton>
      <ActionButton label="TV off" action={() => devicePost("tv/off")} isDarkMode={isDarkMode}>
        <FaPowerOff />
      </ActionButton>
    </>
  );
}
