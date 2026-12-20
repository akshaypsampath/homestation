import { Box, Flex, Icon, Slider, SliderFilledTrack, SliderThumb, SliderTrack, Text } from "@chakra-ui/react";
import { FaBroadcastTower, FaHeadphones, FaPause, FaPlay, FaTv, FaVolumeDown, FaVolumeUp } from "react-icons/fa";
import { usePlayer } from "../services/player-context";
import { RADIO_TILE_COLORS, clock } from "../services/radio-format";

/**
 * Phone layout's player: station artwork, name, live / elapsed time, a round
 * play-pause button, and the radio volume underneath (the kiosk keeps
 * RadioPlayer + RadioVolume instead).
 */
export default function NowPlayingCard({ isDarkMode }: { isDarkMode: boolean }) {
  const player = usePlayer();
  const { current, isPlaying, time, duration, volume } = player;
  const isVideo = current.type === "youtube";
  const index = Math.max(0, player.stations.findIndex((s) => s.id === current.id));
  const muted = isDarkMode ? "whiteAlpha.700" : "gray.500";
  // Over Tailscale this card is a remote for the TV's player.
  const remote = player.remote;
  const offline = !!remote && !remote.connected;
  const status = offline
    ? "TV player isn't open"
    : isVideo
      ? `${clock(time)} / ${clock(duration)}`
      : isPlaying
        ? "Live radio"
        : "Radio · paused";

  return (
    <Box>
      <Flex align="center" gap="12px">
        <Box
          flexShrink={0}
          w="56px"
          h="56px"
          borderRadius="14px"
          overflow="hidden"
          boxShadow="0 2px 6px rgba(0,0,0,0.18)"
          display="flex"
          alignItems="center"
          justifyContent="center"
          color="white"
          fontSize="22px"
          background={
            isVideo
              ? `#222 center/cover url(https://i.ytimg.com/vi/${current.videoId}/mqdefault.jpg)`
              : RADIO_TILE_COLORS[index % RADIO_TILE_COLORS.length]
          }
        >
          {!isVideo && <FaBroadcastTower />}
        </Box>
        <Box flex={1} minW={0}>
          <Text fontSize="16px" fontWeight="bold" lineHeight={1.2} noOfLines={1}>
            {current.name}
          </Text>
          <Flex align="center" gap="5px" fontSize="13px" color={offline ? "orange.400" : muted} mt="2px">
            {remote && <FaTv />}
            <Text>{remote && !offline ? `${remote.listening ? "On TV & here" : "On TV"} · ${status}` : status}</Text>
          </Flex>
        </Box>
        {/* Over Tailscale: also play the TV's audio on this device (a second speaker). */}
        {remote?.toggleListening && (
          <Box
            as="button"
            type="button"
            onClick={remote.toggleListening}
            disabled={offline}
            opacity={offline ? 0.4 : 1}
            flexShrink={0}
            w="40px"
            h="40px"
            borderRadius="full"
            bg={remote.blocked ? "orange.400" : remote.listening ? "blue.500" : isDarkMode ? "whiteAlpha.200" : "blackAlpha.100"}
            color={remote.listening ? "white" : muted}
            display="flex"
            alignItems="center"
            justifyContent="center"
            fontSize="16px"
            transition="transform 0.1s ease, background 0.15s ease"
            _active={{ transform: "scale(0.94)" }}
            aria-pressed={!!remote.listening}
            aria-label={remote.blocked ? "Tap to start the audio on this device" : remote.listening ? "Stop playing on this device" : "Also play on this device"}
            title={remote.blocked ? "Tap to start the audio here" : remote.listening ? "Stop playing here" : "Also play here"}
          >
            <FaHeadphones />
          </Box>
        )}
        <Box
          as="button"
          type="button"
          onClick={player.togglePlay}
          disabled={offline}
          opacity={offline ? 0.4 : 1}
          flexShrink={0}
          w="48px"
          h="48px"
          borderRadius="full"
          bg={isDarkMode ? "whiteAlpha.900" : "gray.800"}
          color={isDarkMode ? "gray.900" : "white"}
          display="flex"
          alignItems="center"
          justifyContent="center"
          fontSize="18px"
          boxShadow="0 2px 6px rgba(0,0,0,0.2)"
          transition="transform 0.1s ease"
          _active={{ transform: "scale(0.94)" }}
          aria-label={`${isPlaying ? "Pause" : "Play"} ${current.name}`}
        >
          <Icon as={isPlaying ? FaPause : FaPlay} ml={isPlaying ? 0 : "3px"} />
        </Box>
      </Flex>
      <Flex align="center" gap="10px" mt="14px" color={muted} fontSize="14px">
        <FaVolumeDown />
        <Slider aria-label="Radio volume" value={volume} onChange={player.setVolume} min={0} max={1} step={0.05} focusThumbOnChange={false}>
          <SliderTrack h="4px" bg={isDarkMode ? "whiteAlpha.300" : "blackAlpha.200"}>
            <SliderFilledTrack bg={isDarkMode ? "whiteAlpha.800" : "gray.600"} />
          </SliderTrack>
          <SliderThumb boxSize="18px" boxShadow="0 1px 4px rgba(0,0,0,0.3)" />
        </Slider>
        <FaVolumeUp />
      </Flex>
      {/* While this phone plays a video along with the TV: nudge its timing. */}
      {remote?.listening && isVideo && remote.nudgeSync && (
        <Flex align="center" gap="8px" mt="12px" color={muted} fontSize="13px">
          <Text flex={1}>Phone behind? Tap +</Text>
          {([-50, 50] as const).map((d) => (
            <Box
              key={d}
              as="button"
              type="button"
              onClick={() => remote.nudgeSync?.(d)}
              w="52px"
              h="30px"
              borderRadius="full"
              bg={isDarkMode ? "whiteAlpha.200" : "blackAlpha.100"}
              fontSize="13px"
              fontWeight="semibold"
              transition="transform 0.1s ease"
              _active={{ transform: "scale(0.94)" }}
              order={d < 0 ? 0 : 2}
              aria-label={d < 0 ? "Play this phone 50 milliseconds later" : "Play this phone 50 milliseconds earlier"}
            >
              {d < 0 ? "−50" : "+50"}
            </Box>
          ))}
          <Text order={1} minW="56px" textAlign="center" sx={{ fontVariantNumeric: "tabular-nums" }}>
            {(remote.syncMs ?? 0) > 0 ? "+" : ""}
            {remote.syncMs ?? 0}ms
          </Text>
        </Flex>
      )}
    </Box>
  );
}
