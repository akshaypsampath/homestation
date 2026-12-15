import { Box, Text } from "@chakra-ui/react";
import { useRef } from "react";
import { FaFire, FaSnowflake } from "react-icons/fa";
import { MdBrightnessHigh, MdBrightnessLow } from "react-icons/md";
import { ActionButton, ButtonPair, FluidButtons, HoldButton } from "./ControlButtons";
import { ControlStrip, StripDivider } from "./ControlStrip";
import { devicePost, useDeviceAvailable } from "../services/device-api";

/**
 * Bedroom light buttons: the same scenes as the Alt+` / Alt+1..6 / Alt+- / Alt+=
 * hotkeys, plus four sunset colours (server/scenes.js), reached through
 * hub-api's /device/scenes. Renders nothing where hub-api isn't serving the page.
 */

// Swatch colours approximate each preset's colour (see server/scenes.js); brightness is in the tooltip.
const PRESETS: { id: string; label: string; color: string }[] = [
  { id: "preset1", label: "15%, very warm (Alt+1)", color: "#ffa64d" },
  { id: "preset2", label: "30%, warm (Alt+2)", color: "#ffb46b" },
  { id: "preset3", label: "50%, slightly warm (Alt+3)", color: "#ffc994" },
  { id: "preset4", label: "75%, neutral (Alt+4)", color: "#ffe2c4" },
  { id: "preset5", label: "100%, neutral/cool (Alt+5)", color: "#fff1e4" },
  { id: "preset6", label: "35%, blue + purple (Alt+6)", color: "linear-gradient(135deg, #3b5bff 45%, #a640ff 55%)" },
];

// Sunset colours (server/scenes.js): dashboard only, no hotkey.
const COLORS = [
  { id: "deepred", label: "Deep red", color: "#d1121b" },
  { id: "amber", label: "Amber", color: "#ff8c00" },
  { id: "pink", label: "Pink", color: "#ff7fae" },
  { id: "magenta", label: "Magenta", color: "#e01ad0" },
];

export default function LightControls({ isDarkMode, bgGradient = "", phone = false }: { isDarkMode: boolean; bgGradient?: string; phone?: boolean }) {
  const available = useDeviceAvailable();
  // Warmer/cooler and brighter/dimmer read both bulbs, then set them -- a few
  // seconds. While one is still going, skip presses (and held repeats)
  // instead of queueing them up.
  const stepBusy = useRef(false);

  if (!available) return null;

  const scene = (name: string) => () => devicePost(`scenes/scene/${name}`);

  const step = (name: "warmer" | "cooler" | "dimmer" | "brighter") => {
    if (stepBusy.current) return;
    stepBusy.current = true;
    scene(name)()
      .catch((err) => console.error(err))
      .then(() => {
        stepBusy.current = false;
      });
  };

  const off = (
    <ActionButton label="Lights off (Alt+`)" action={scene("off")} isDarkMode={isDarkMode}>
      <Text fontSize="0.7em" fontWeight="bold">
        Off
      </Text>
    </ActionButton>
  );
  const presets = PRESETS.map((p, i) => (
    <ActionButton key={p.id} label={p.label} action={scene(p.id)} isDarkMode={isDarkMode}>
      <Box
        w="1.4em"
        h="1.4em"
        borderRadius="full"
        background={p.color}
        display="flex"
        alignItems="center"
        justifyContent="center"
        boxShadow="inset 0 0 0 1px rgba(0,0,0,0.15)"
      >
        <Text fontSize="0.6em" fontWeight="bold" color="gray.800">
          {i + 1}
        </Text>
      </Box>
    </ActionButton>
  ));
  // Mirrored minus/plus pairs, same shape as the header's brightness/volume pairs.
  const pairs = (
    <>
      <ButtonPair>
        <HoldButton label="Dimmer" side="left" onStep={() => step("dimmer")} isDarkMode={isDarkMode}>
          <MdBrightnessLow />
        </HoldButton>
        <HoldButton label="Brighter" side="right" onStep={() => step("brighter")} isDarkMode={isDarkMode}>
          <MdBrightnessHigh />
        </HoldButton>
      </ButtonPair>
      <ButtonPair>
        <HoldButton label="Warmer (Alt+-)" side="left" onStep={() => step("warmer")} isDarkMode={isDarkMode}>
          <FaFire />
        </HoldButton>
        <HoldButton label="Cooler (Alt+=)" side="right" onStep={() => step("cooler")} isDarkMode={isDarkMode}>
          <FaSnowflake />
        </HoldButton>
      </ButtonPair>
    </>
  );
  const colors = COLORS.map((c) => (
    <ActionButton key={c.id} label={c.label} action={scene(c.id)} isDarkMode={isDarkMode}>
      <Box w="1.4em" h="1.4em" borderRadius="full" background={c.color} boxShadow="inset 0 0 0 1px rgba(0,0,0,0.15)" />
    </ActionButton>
  ));

  if (phone) {
    // Phone: even rows that fill the card -- Off + presets, then the two pairs, then the colours.
    return (
      <FluidButtons value={true}>
        <Box display="grid" gridTemplateColumns="repeat(7, minmax(0, 1fr))" gap="6px" role="group" aria-label="Bedroom Lights">
          {off}
          {presets}
        </Box>
        <Box display="grid" gridTemplateColumns="repeat(4, minmax(0, 1fr))" gap="6px" mt="6px">
          {pairs}
        </Box>
        <Box display="grid" gridTemplateColumns="repeat(4, minmax(0, 1fr))" gap="6px" mt="6px">
          {colors}
        </Box>
      </FluidButtons>
    );
  }

  const divider = <StripDivider isDarkMode={isDarkMode} />;

  return (
    <ControlStrip label={["Bedroom", "Lights"]} isDarkMode={isDarkMode} bgGradient={bgGradient} fill>
      {off}
      {divider}
      {presets}
      {pairs}
      {divider}
      {colors}
    </ControlStrip>
  );
}
