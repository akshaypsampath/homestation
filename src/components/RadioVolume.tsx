import { Box, Slider, SliderFilledTrack, SliderThumb, SliderTrack, Text } from "@chakra-ui/react";
import { usePlayer } from "../services/player-context";
import { buttonColors } from "../services/device-api";

/**
 * Radio volume for the header: a double-wide box in the same style as the
 * other buttons -- exactly as wide as a mirrored pair (two buttons + 2px) -- with a small
 * label over the slider. Controls the dashboard's own player (radio streams
 * and YouTube stations), not the TV's volume.
 */
export default function RadioVolume({ isDarkMode }: { isDarkMode: boolean }) {
  const { volume, setVolume } = usePlayer();
  const c = buttonColors(isDarkMode);
  return (
    <Box
      flexShrink={0}
      fontSize="1.1em"
      w="calc(5.2em + 2px)"
      h="2.6em"
      borderRadius="0.6em"
      bg={c.bg}
      boxShadow={c.shadow}
      color={c.fg}
      px="0.6em"
      display="flex"
      flexDirection="column"
      justifyContent="center"
      role="group"
      aria-label="Radio volume"
    >
      <Text fontSize="0.5em" fontWeight="semibold" letterSpacing="0.06em" textTransform="uppercase" opacity={0.7} lineHeight={1} mb="0.5em" textAlign="left">
        Radio volume
      </Text>
      <Slider aria-label="Radio volume" value={volume} onChange={setVolume} min={0} max={1} step={0.05} focusThumbOnChange={false}>
        <SliderTrack h="4px" bg={isDarkMode ? "whiteAlpha.300" : "blackAlpha.200"}>
          <SliderFilledTrack bg={c.fg} />
        </SliderTrack>
        <SliderThumb boxSize="0.8em" />
      </Slider>
    </Box>
  );
}
